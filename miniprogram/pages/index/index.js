// pages/index/index.js
// 卡通刺猬风格首页：简洁清爽

Page({
  data: {
    rulesOpen: false,
    bgmPlaying: false,    // BGM 是否正在播放（控制按钮 UI）
  },

  onShow() {
    // 同步 BGM 开关状态（按钮跟用户意图走，避开 onPlay 回调时序问题）
    const app = getApp();
    this.setData({ bgmPlaying: app.getBgmEnabled() });
  },

  /** 切换 BGM 开关 */
  onToggleBgm() {
    const enabled = getApp().toggleBgm();
    this.setData({ bgmPlaying: enabled });
  },

  /** 快速开始：普通模式 */
  onQuickStart() {
    wx.navigateTo({ url: '/pages/game/game?mode=normal' });
  },

  /** 查看历史战绩 */
  onGoStats() {
    wx.navigateTo({ url: '/pages/stats/stats' });
  },

  /** 打开规则弹窗 */
  onOpenRules() {
    this.setData({ rulesOpen: true });
  },

  /** 关闭规则弹窗 */
  onCloseRules() {
    this.setData({ rulesOpen: false });
  }
});
