// cloudfunctions/newGame/index.js
// 开局云函数（双模式支持）
// Mode A（vector）：加载向量 → LLM smart_pick 选词 → 算排名表 → 存数据库
// Mode B（embedding）：选词 → 调 Embedding API → 存目标词向量 → 不计算排名表
// 通过环境变量 SIMILARITY_MODE 切换，默认 'vector'

const cloud = require('wx-server-sdk')
const OpenAI = require('openai').default
const fs = require('fs')
const path = require('path')
const WORD_POOL = require('./word-pool')  // 词池数据（53219 个词）

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 云函数超时配置（Mode A 首次需下载 41MB 向量文件，Mode B 只需调 API）
exports.config = { timeout: 60 }

// 清理 7 天前的过期局记录（每次开局顺手清理，避免数据库无限增长）
async function cleanExpiredGames() {
  try {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    await db.collection('games').where({
      createdAt: db.command.lt(sevenDaysAgo)
    }).remove()
  } catch (e) {
    console.warn('清理过期记录失败（不影响开局）:', e.message)
  }
}

// ===== 词池与 blocklist =====
// blocklist：禁用词不作出题目标词
const blocklist = new Set()
const blPath = path.join(__dirname, 'blocklist.txt')
if (fs.existsSync(blPath)) {
  fs.readFileSync(blPath, 'utf8').split('\n').forEach(l => {
    const w = l.trim()
    if (w && !w.startsWith('#')) blocklist.add(w)
  })
}
const _playable = WORD_POOL.filter(w => !blocklist.has(w))
console.log(`词池：${WORD_POOL.length} 词，可玩 ${_playable.length}，禁用 ${blocklist.size}`)

// ===== LLM 客户端 =====
function llmClient() {
  const apiKey = process.env.LLM_API_KEY
  if (!apiKey || apiKey === 'your-dashscope-api-key') return null
  return new OpenAI({ baseURL: process.env.LLM_BASE_URL, apiKey, timeout: 30000 })
}

// ===== Embedding API 客户端 =====
function embeddingClient() {
  const apiKey = process.env.LLM_API_KEY
  if (!apiKey || apiKey === 'your-dashscope-api-key') return null
  return new OpenAI({ baseURL: process.env.LLM_BASE_URL, apiKey, timeout: 30000 })
}

/** 获取一个词的向量（调阿里云百炼 text-embedding-v3） */
async function getEmbedding(word) {
  const client = embeddingClient()
  if (!client) return null
  const resp = await client.embeddings.create({
    model: process.env.EMBEDDING_MODEL || 'text-embedding-v3',
    input: word,
  })
  return resp.data[0].embedding
}

// ===== Mode A：向量方案（原代码） =====

// 云存储 FileID
const CLOUD_ENV = 'cloud1-d3gr2aofwe81463b1'
const CLOUD_BUCKET = '636c-cloud1-d3gr2aofwe81463b1-1310505335'
const CLOUD_BASE = `cloud://${CLOUD_ENV}.${CLOUD_BUCKET}`
const VECTOR_BIN_FILEID = `${CLOUD_BASE}/vectors/vectors-f32.bin`
const VECTOR_META_FILEID = `${CLOUD_BASE}/vectors/vectors-words.json`
const BLOCKLIST_FILEID = `${CLOUD_BASE}/vectors/blocklist.txt`
const CACHE_DIR = '/tmp'
const CACHE_BIN = path.join(CACHE_DIR, 'vectors-f32.bin')
const CACHE_META = path.join(CACHE_DIR, 'vectors-words.json')
const CACHE_BL = path.join(CACHE_DIR, 'blocklist.txt')

let _vecs = null, _words = null, _wordIndex = null, _norms = null

async function downloadFromCloud(cloudPath, localPath) {
  if (fs.existsSync(localPath)) return
  const res = await cloud.downloadFile({ fileID: cloudPath })
  fs.writeFileSync(localPath, res.fileContent)
}

async function ensureLoaded() {
  if (_vecs) return
  await downloadFromCloud(VECTOR_META_FILEID, CACHE_META)
  await downloadFromCloud(VECTOR_BIN_FILEID, CACHE_BIN)
  await downloadFromCloud(BLOCKLIST_FILEID, CACHE_BL).catch(() => {})

  const meta = JSON.parse(fs.readFileSync(CACHE_META, 'utf8'))
  _words = meta.words
  const dim = meta.dim
  const buf = fs.readFileSync(CACHE_BIN)
  _vecs = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
  _wordIndex = new Map()
  for (let i = 0; i < _words.length; i++) _wordIndex.set(_words[i], i)
  console.log(`Mode A 向量加载完成：${_words.length}词 ${dim}维`)
}

function ensureNorms() {
  if (_norms) return
  const n = _words.length
  const dim = _vecs.length / n
  _norms = new Float32Array(n * dim)
  for (let i = 0; i < n; i++) {
    const off = i * dim
    let nrm = 0
    for (let k = 0; k < dim; k++) nrm += _vecs[off + k] * _vecs[off + k]
    nrm = Math.sqrt(nrm) || 1
    for (let k = 0; k < dim; k++) _norms[off + k] = _vecs[off + k] / nrm
  }
}

function computeRankings(target) {
  ensureNorms()
  const n = _words.length
  const dim = _vecs.length / n
  const ti = _wordIndex.get(target)
  const tv = new Float32Array(dim)
  let tnorm = 0
  for (let k = 0; k < dim; k++) tnorm += _vecs[ti * dim + k] * _vecs[ti * dim + k]
  tnorm = Math.sqrt(tnorm) || 1
  for (let k = 0; k < dim; k++) tv[k] = _vecs[ti * dim + k] / tnorm
  const sims = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const off = i * dim
    let dot = 0
    for (let k = 0; k < dim; k++) dot += _norms[off + k] * tv[k]
    sims[i] = dot
  }
  const order = Array.from({ length: n }, (_, i) => i)
  order.sort((a, b) => sims[b] - sims[a])
  const rankings = {}
  for (let r = 0; r < n; r++) rankings[_words[order[r]]] = r + 1
  return rankings
}

function leaksTarget(text, target) {
  if (!text) return false
  if (target.length < 2) return [...text].some(c => target.includes(c))
  for (let i = 0; i < target.length - 1; i++) {
    if (text.includes(target.slice(i, i + 2))) return true
  }
  return false
}

function buildPickPrompt(candidateWords) {
  const cand = candidateWords.map((w, i) => `${i + 1}. ${w}`).join('\n')
  return `你是猜词游戏出题官。从下列候选词中选出 1 个作目标词，并生成 3 条递进提示。

候选词：
${cand}

【选词】词义明确、可多向联想、适合聚会玩、难度适中（避开生僻词与一眼即中的词）。
不要选：含生僻/繁体字的词、生僻成语、口语短语、专业术语。

【提示】三条从宽到窄，后一条比前一条更接近答案：
1. t1 类别：词性+大类，如「一种水果」「亚洲国家」，≤10 字
2. t2 范围：从产地/体型/颜色/材质/功能/时代/场景切入，如「常见于热带地区」，≤20 字
3. t3 特征：鲜明具体的细节，如「果皮有刺且气味浓烈」，≤20 字

三条均不得出现目标词的任何一字，不带引号前缀。

只输出 JSON：
{"chosen":"候选词之一","reason":"≤20字","t1":"","t2":"","t3":""}`
}

async function smartPick(candidateWords) {
  const client = llmClient()
  if (!client) return null
  const prompt = buildPickPrompt(candidateWords)
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await client.chat.completions.create({
        model: process.env.LLM_MODEL || 'qwen-turbo',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.8,
        max_tokens: 400,
        response_format: { type: 'json_object' },
        // qwen3.7/3.8/3.6/3.5 系列默认开启思考模式，思考 token 会吃光 max_tokens:400
        // 导致 JSON 被截断、JSON.parse 抛异常 → 重试 2×30s 撞上函数 60s 超时。
        // 选词+生成 3 条短提示不需要推理，显式关闭。
        // 注意：必须放在参数顶层，extra_body 在 openai-node SDK 里不被识别会被丢弃。
        enable_thinking: false,
      })
      const result = JSON.parse(resp.choices[0].message.content.trim())
      const chosen = result.chosen || ''
      if (!candidateWords.includes(chosen)) continue
      const t1 = (result.t1 && result.t1.length <= 20 && !leaksTarget(result.t1, chosen)) ? result.t1 : null
      const t2 = (result.t2 && result.t2.length <= 30 && !leaksTarget(result.t2, chosen)) ? result.t2 : null
      const t3 = (result.t3 && result.t3.length <= 30 && !leaksTarget(result.t3, chosen)) ? result.t3 : null
      return { target: chosen, t1, t2, t3 }
    } catch (e) {
      console.log(`smart_pick attempt${attempt + 1} 异常：${e.message}`)
      continue
    }
  }
  return null
}

function sampleCandidates(n) {
  const pool = _playable
  const out = []
  const used = new Set()
  while (out.length < n && out.length < pool.length) {
    const w = pool[Math.floor(Math.random() * pool.length)]
    if (!used.has(w)) { used.add(w); out.push(w) }
  }
  return out
}

// Mode A 开局逻辑
async function newGameVector(event) {
  await ensureLoaded()

  const mode = event.mode || 'normal'
  console.log(`Mode A (vector)：${mode}`)

  // 顺手清理 7 天前的过期局记录
  await cleanExpiredGames()

  const candidates = sampleCandidates(5)
  const pick = await smartPick(candidates)
  let target, preT1, preT2, preT3

  if (pick) {
    target = pick.target
    preT1 = pick.t1       // 类别提示（直接展示在字数后）
    preT2 = pick.t2       // 范围提示（按钮1）
    preT3 = pick.t3       // 特征提示（按钮2）
  } else {
    target = _playable[Math.floor(Math.random() * _playable.length)]
    preT1 = null
    preT2 = null
    preT3 = null
  }

  const rankings = computeRankings(target)

  const addResult = await db.collection('games').add({
    data: {
      target,
      rankings,
      t1: preT1,
      t2: preT2,
      t3: preT3,
      qa: null,
      mode,
      similarityMode: 'vector',
      createdAt: db.serverDate()
    }
  })
  const gameId = addResult._id

  return { gameId, wordCount: _words.length, len: target.length, similarityMode: 'vector', t1: preT1 }
}

// ===== Mode B：Embedding API 方案 =====

// Mode B 开局逻辑（选词/T1+T2+T3 预生成与 Mode A 共用同一套 LLM 流程）
async function newGameEmbedding(event) {
  const mode = event.mode || 'normal'
  console.log(`Mode B (embedding)：${mode}`)

  // 顺手清理 7 天前的过期局记录
  await cleanExpiredGames()

  // === 智能选词：与 Mode A 共用 sampleCandidates + smartPick ===
  const candidates = sampleCandidates(5)
  const pick = await smartPick(candidates)
  let target, preT1, preT2, preT3

  if (pick) {
    target = pick.target
    preT1 = pick.t1       // 类别提示（直接展示）
    preT2 = pick.t2       // 范围提示（按钮1）
    preT3 = pick.t3       // 特征提示（按钮2）
  } else {
    // LLM 选题失败 → 随机降级（与 Mode A 一致）
    target = _playable[Math.floor(Math.random() * _playable.length)]
    preT1 = null
    preT2 = null
    preT3 = null
  }
  console.log(`目标词：${target}（长度 ${target.length}）`)

  // === 调 Embedding API 获取目标词向量 ===
  let targetVec = null
  try {
    targetVec = await getEmbedding(target)
    console.log(`目标词向量维度：${targetVec ? targetVec.length : 'null'}`)
  } catch (e) {
    console.warn(`Embedding 获取失败：${e.message}，将返回空向量`)
    targetVec = null
  }

  const addResult = await db.collection('games').add({
    data: {
      target,
      targetVec,
      t1: preT1,
      t2: preT2,
      t3: preT3,
      qa: null,
      mode,
      similarityMode: 'embedding',
      createdAt: db.serverDate()
    }
  })
  const gameId = addResult._id

  return { gameId, len: target.length, similarityMode: 'embedding', wordCount: _playable.length, t1: preT1 }
}

// ===== 云函数入口 =====
exports.main = async (event, context) => {
  const simMode = process.env.SIMILARITY_MODE || 'vector'

  if (simMode === 'embedding') {
    return await newGameEmbedding(event)
  } else {
    return await newGameVector(event)
  }
}
