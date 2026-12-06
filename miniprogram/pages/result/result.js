// pages/result/result.js
// 结算页：展示猜中后的成绩和庆祝动画

Page({
  data: {
    // 游戏成绩数据（从游戏页传入）
    targetWord: '',            // 目标词
    targetChars: [],           // 目标词拆字数组，供 wxml 逐字渲染彩色卡片
    safeTop: 20,               // 顶部安全区(px)：胶囊按钮底部 + 间距
    guessCount: 0,             // 猜测次数
    maxScore: 0,               // 最高相关度（数值，用于计算）
    maxScoreDisplay: '0.00',   // 最高相关度（字符串，用于显示）
    totalTime: '0:00',         // 总用时
    hintUsed: '0/3',           // 提示使用
    praise: '',                // 趣味评价
    won: false,                // 是否猜中（true=胜利，false=放弃）
    scoreHistory: [],          // 真实猜测得分序列：[{score, order}]
    chartWidth: 0              // Canvas 实际宽度（px），支持水平滚动
  },

  _drawRetryCount: 0,          // Canvas 节点查询重试计数（非 data 字段）

  onLoad(options) {
    // 顶部安全区高度（navigationStyle:custom）
    this.setData({ safeTop: getApp().globalData.safeTop || 20 });
    // 从游戏页接收数据
    if (options.data) {
      const gameData = JSON.parse(decodeURIComponent(options.data));
      const word = gameData.targetWord || '';
      this.setData({
        targetWord: word,
        targetChars: word ? word.split('') : [],
        guessCount: gameData.guessCount || 0,
        maxScore: parseFloat((gameData.maxScore || 0).toFixed(2)),
        maxScoreDisplay: (gameData.maxScore || 0).toFixed(2),
        totalTime: gameData.totalTime || '0:00',
        hintUsed: gameData.hintUsed || '0/3',
        mode: gameData.mode || 'normal',   // 接收模式，供"再来一局"使用
        won: gameData.won || false,
        praise: this.getPraise(gameData.guessCount || 0),
        scoreHistory: gameData.scoreHistory || []
      });
    }
  },



  /** 页面就绪后开始绘制流程：字体加载 → 尺寸计算 → 等待渲染 → 绘制 */
  onReady() {
    this._prepareAndDraw();
  },

  /** 完整的绘制准备流程：字体加载 → 尺寸计算 → 等待渲染 → 绘制 */
  async _prepareAndDraw() {
    // 步骤1：在当前页面上下文加载字体（不管全局状态，每次都调用）
    await this._loadFontForCanvas();

    // 步骤2：计算并设置 canvas 宽度（触发 wxml 渲染）
    await this._calcAndSetChartWidth();

    // 步骤3：等待 wxml 渲染完成后，查询 canvas 节点并绘制（带重试）
    this._drawRetryCount = 0;
    this._queryAndDraw();
  },

  /** 在当前页面上下文加载字体（Canvas 2D 必须在本页调用，不管全局状态） */
  _loadFontForCanvas() {
    return new Promise((resolve) => {
      // 始终调用 wx.loadFontFace：success 只表示下载完成，
      // 但每次调用都会在当前页面 Canvas 上下文注册字体
      wx.loadFontFace({
        family: 'ZCOOL',
        source: 'url("https://fenger-bucket.oss-cn-beijing.aliyuncs.com/word_guess/fonts/ZCOOLKuaiLe-Regular.woff2")',
        success: () => {
          const app = getApp();
          app.globalData.fontsLoaded = app.globalData.fontsLoaded || {};
          app.globalData.fontsLoaded.ZCOOL = true;
          resolve();
        },
        fail: () => {
          const app = getApp();
          app.globalData.fontsLoaded = app.globalData.fontsLoaded || {};
          app.globalData.fontsLoaded.ZCOOL = false;
          resolve(); // 失败也继续，用系统字体降级
        }
      });
    });
  },

  /** 根据数据计算 canvas 需要的宽度，并更新到 wxml 触发渲染 */
  _calcAndSetChartWidth() {
    return new Promise((resolve) => {
      const history = this.data.scoreHistory;
      if (!history || history.length === 0) {
        resolve();
        return;
      }

      // 查询 scroll-view 容器宽度作为最小宽度
      const query = wx.createSelectorQuery();
      query.select('.chart-scroll').boundingClientRect();
      query.exec((res) => {
        const containerWidth = (res[0] && res[0].width) || 300;
        const minPointSpacing = 70;
        const leftPad = 40;
        const rightPad = 40;
        const count = history.length;
        const rightmostX = count === 1
          ? leftPad + 50 + rightPad
          : leftPad + (count - 1) * minPointSpacing + rightPad;
        const neededWidth = Math.max(containerWidth, rightmostX);

        // setData 并等待渲染完成（消除与绘制的竞态）
        this.setData({ chartWidth: neededWidth }, () => {
          resolve();
        });
      });
    });
  },

  /** 查询 canvas 节点并绘制（带重试，应对节点未就绪的情况） */
  _queryAndDraw() {
    const maxRetries = 5;
    const query = wx.createSelectorQuery();
    query.select('#scoreChart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res[0] || !res[0].node) {
          // 节点未就绪，延迟重试
          if (this._drawRetryCount < maxRetries) {
            this._drawRetryCount++;
            setTimeout(() => this._queryAndDraw(), 100);
          }
          return;
        }
        // 节点就绪，执行绘制
        this.drawScoreChart(res[0]);
      });
  },

  /** 用 Canvas 2D 绘制逼近路径曲线（从真实猜测数据生成坐标点，显示词和分数） */
  drawScoreChart(canvasInfo) {
    const canvas = canvasInfo.node;
    const ctx = canvas.getContext('2d');
    const dpr = wx.getSystemInfoSync().pixelRatio;

    const history = this.data.scoreHistory;
    if (!history || history.length === 0) return;

    // 设置 canvas 像素尺寸（会清空内容，必须在绘制前设置一次）
    canvas.width = canvasInfo.width * dpr;
    canvas.height = canvasInfo.height * dpr;
    ctx.scale(dpr, dpr);

    const minPointSpacing = 70;
    const padding = { top: 45, right: 40, bottom: 45, left: 40 };
    const points = this._scoreHistoryToPoints(history, minPointSpacing, padding.left);

    const h = canvasInfo.height;
    const chartH = h - padding.top - padding.bottom;
    const sy = chartH / 100;
    const wordFontSize = 14;
    const scoreFontSize = 12;

    // 统一字体引用格式（ZCOOL 始终加引号）
    ctx.font = `${wordFontSize}px "ZCOOL", "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 描边层（深色底）
    ctx.beginPath();
    ctx.moveTo(points[0].x, padding.top + points[0].y * sy);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, padding.top + points[i].y * sy);
    }
    ctx.strokeStyle = '#3A3A3A';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 主线层（亮色）
    ctx.beginPath();
    ctx.moveTo(points[0].x, padding.top + points[0].y * sy);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, padding.top + points[i].y * sy);
    }
    ctx.strokeStyle = '#FFB347';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 数据点：词 + 分数 + 圆点
    points.forEach((p, i) => {
      const isLast = i === points.length - 1;
      const isWin = this.data.won && isLast;
      const x = p.x;
      const y = padding.top + p.y * sy;
      const item = history[i];

      const textColor = isWin ? '#A8E6A3' : '#3A3A3A';
      const dotColor = isWin ? '#A8E6A3' : '#FFB347';
      const dotBorderColor = isWin ? '#6BC46B' : '#E8953A';

      // 词（上方）
      ctx.font = `${wordFontSize}px "ZCOOL", "PingFang SC", sans-serif`;
      ctx.fillStyle = textColor;
      ctx.fillText(item.word || '', x, y - 18);

      // 分数（下方）
      ctx.font = `${scoreFontSize}px "ZCOOL", "PingFang SC", sans-serif`;
      ctx.fillStyle = textColor;
      ctx.fillText(`${item.scoreDisplay || '0.00'}%`, x, y + 18);

      // 圆点
      ctx.beginPath();
      ctx.arc(x, y, isWin ? 8 : 5, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.fill();
      ctx.strokeStyle = dotBorderColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
  },

  /** 将猜测得分序列映射为坐标点（按固定 px 间距排列） */
  _scoreHistoryToPoints(history, spacing, leftPad) {
    const count = history.length;
    if (count === 0) return [];

    return history.map((item, i) => {
      const x = count === 1 ? leftPad + 50 : leftPad + i * spacing;
      const y = 100 - Math.min(Math.max(item.score, 0), 100);
      return { x, y, score: item.score };
    });
  },

  /** 根据猜测次数返回趣味评价 */
  getPraise(count) {
    if (count <= 0) return '';
    if (count <= 3) return '⚡ 直觉型选手！';
    if (count <= 6) return '⭐ 逻辑大师！';
    if (count <= 10) return ' 不错不错~';
    return ' 坚持就是胜利！';
  },

  /** 再来一局：重置游戏 */
  onPlayAgain() {
    const mode = this.data.mode || 'normal';
    wx.redirectTo({
      url: `/pages/game/game?mode=${mode}`
    });
  },

  /** 返回首页 */
  onGoHome() {
    wx.reLaunch({
      url: '/pages/index/index'
    });
  },

  /** 页面卸载时恢复 BGM（胜利时被暂停，离开结算页自动继续播放） */
  onUnload() {
    getApp().resumeBgm();
  }
});
