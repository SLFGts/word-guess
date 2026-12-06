// 云函数调用封装（newGame/guess/getHint）
// 兼容两种模式返回格式：
// Mode A (vector): { score: 78.8, won: false }
// Mode B (embedding): { similarity: 0.7234, won: false }

/** 通用云函数调用 */
function callCloud(name, data, timeout) {
  const config = {};
  if (timeout) config.timeout = timeout;
  return wx.cloud.callFunction({ name, data, config }).then(res => {
    const result = res.result;
    if (result && result.error) {
      throw new Error(result.error);
    }
    return result;
  });
}

module.exports = {
  // 开局：返回 { gameId, len, similarityMode }
  // Mode A 还返回 wordCount，Mode B 不返回
  newGame: (mode) => callCloud('newGame', { mode }, 60000),

  // 猜词：返回两种格式之一
  // Mode A: { score: 78.8, won: false } 或 { score: null, message: '词库里没有这个词' }
  // Mode B: { similarity: 0.7234, won: false } 或 { error: '...' }
  // Mode B 每次猜词调 Embedding API，冷启动+API 可能超默认 3s，给 30s
  guess: (gameId, word) => callCloud('guess', { gameId, word }, 30000),

  // 提示（4 层系统：level1=T2 范围 / level2=T3 特征 返回 {hint}；level3=T4 提问裁判 返回 {answer}）
  // T2/T3/T4 均实时调 LLM（最多 3 次重试），默认 3s 必被 -504003 打断，与 newGame 对齐给 60s
  getHint: (gameId, level, question) => callCloud('getHint', { gameId, level, question }, 60000),

  // 调试用：获取目标词答案
  getAnswer: (gameId) => callCloud('getAnswer', { gameId }),
};
