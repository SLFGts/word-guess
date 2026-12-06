// 小程序入口：初始化云开发 + 安全区计算
// 字体通过 app.wxss 中的 @font-face 加载（wx.loadFontFace 不支持本地路径）
App({
  globalData: {
    statusBarHeight: 20,
    safeTop: 20,
    safeBottom: 0,
    fontsLoaded: {},       // 字体加载状态：{ ZCOOL: true/false, PressStart: true/false }
    _sfx: {},              // 音效实例缓存：{ win: InnerAudioContext }
    sfxEnabled: true,      // 音效开关
    _bgm: null,            // 背景音乐实例
    bgmEnabled: true,      // 背景音乐开关（用户可控）
    _bgmPlaying: false     // BGM 当前是否正在播放（由 onPlay/onPause 回调更新）
  },

  /** 播放背景音乐（全局，循环播放） */
  playBgm() {
    if (!this.globalData.bgmEnabled) return;
    if (!this.globalData._bgm) {
      this._createBgm();
    }
    if (this.globalData._bgm) {
      this.globalData._bgm.play();
    }
  },

  /** 创建 BGM 实例（内部方法） */
  _createBgm() {
    const audio = wx.createInnerAudioContext();
    audio.src = 'https://fenger-bucket.oss-cn-beijing.aliyuncs.com/word_guess/audio/bgm.mp3';
    audio.loop = true;
    audio.volume = 0.3;
    // 监听播放事件，同步状态
    audio.onPlay(() => {
      this.globalData._bgmPlaying = true;
    });
    audio.onPause(() => {
      this.globalData._bgmPlaying = false;
    });
    audio.onStop(() => {
      this.globalData._bgmPlaying = false;
    });
    audio.onEnded(() => {
      this.globalData._bgmPlaying = false;
    });
    audio.onError(() => {
      this.globalData._bgmPlaying = false;
    });
    this.globalData._bgm = audio;
  },

  /** 暂停背景音乐 */
  pauseBgm() {
    if (this.globalData._bgm) {
      this.globalData._bgm.pause();
    }
  },

  /** 恢复背景音乐 */
  resumeBgm() {
    if (this.globalData.bgmEnabled && this.globalData._bgm) {
      this.globalData._bgm.play();
    }
  },

  /** 获取 BGM 当前播放状态（实际是否在响，由 onPlay/onPause 回调驱动） */
  getBgmPlaying() {
    return this.globalData._bgmPlaying;
  },

  /** 获取 BGM 用户开关状态（按钮 UI 用；冷启动 onPlay 回调可能未触发，读此值更可靠） */
  getBgmEnabled() {
    return this.globalData.bgmEnabled;
  },

  /** 切换 BGM 开关（用户点击按钮调用） */
  toggleBgm() {
    this.globalData.bgmEnabled = !this.globalData.bgmEnabled;
    if (this.globalData.bgmEnabled) {
      this.playBgm();
    } else {
      this.pauseBgm();
    }
    return this.globalData.bgmEnabled;
  },

  /** 停止背景音乐（销毁实例，释放系统资源） */
  stopBgm() {
    if (this.globalData._bgm) {
      this.globalData._bgm.destroy();
      this.globalData._bgm = null;
      this.globalData._bgmPlaying = false;
    }
  },

  /** 播放音效 */
  playSfx(name) {
    if (!this.globalData.sfxEnabled) return;
    const url = this._getSfxUrl(name);
    if (!url) return;

    if (!this.globalData._sfx[name]) {
      const audio = wx.createInnerAudioContext();
      audio.src = url;
      audio.volume = 0.6;
      audio._started = false;  // 是否已播放过（用于判断是否需要 seek 回头）
      this.globalData._sfx[name] = audio;
    }
    const audio = this.globalData._sfx[name];
    // 已播放过的实例先 seek(0) 回到开头；新实例直接 play，避免 seek 报错
    if (audio._started) {
      audio.seek(0);
    }
    audio._started = true;
    audio.play();
  },

  /** 获取音效 URL（OSS 路径） */
  _getSfxUrl(name) {
    const base = 'https://fenger-bucket.oss-cn-beijing.aliyuncs.com/word_guess/audio';
    const map = {
      win: `${base}/win.mp3`,
      click: `${base}/click.mp3`,
      hint: `${base}/hint.mp3`,
      fail: `${base}/fail.mp3`,
    };
    return map[name] || '';
  },

  /** 预加载单个字体 */
  _loadFont(family, url) {
    wx.loadFontFace({
      family,
      source: `url("${url}")`,
      success: () => {
        this.globalData.fontsLoaded[family] = true;
      },
      fail: () => {
        this.globalData.fontsLoaded[family] = false;
        console.log(`${family} 字体加载失败，使用系统默认字体`);
      }
    });
  },

  onLaunch() {
    // 初始化云开发
    if (!wx.cloud) {
      console.error('请使用基础库 2.2.3 或以上以支持云开发');
      return;
    }
    wx.cloud.init({ env: 'cloud1-d3gr2aofwe81463b1', traceUser: true });

    // 获取系统信息，计算全局安全区
    try {
      const info = wx.getSystemInfoSync();
      this.globalData.statusBarHeight = info.statusBarHeight || 20;

      // 胶囊按钮位置（右上角 ··· ⊙）
      const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      // 顶部安全区 = 胶囊按钮底部 + 4px 间距，确保内容不超过胶囊
      const menuBottom = menu ? menu.bottom + 4 : this.globalData.statusBarHeight + 44;
      this.globalData.safeTop = Math.max(this.globalData.statusBarHeight, menuBottom);

      // 底部安全区：iPhone X 系列有底部横条
      this.globalData.safeBottom = info.safeAreaInsets ? info.safeAreaInsets.bottom : 0;
    } catch (e) { /* 取不到时用默认值 */ }

    // 全局预加载所有自定义字体（启动时加载，后续页面直接使用）
    this._loadFont('ZCOOL', 'https://fenger-bucket.oss-cn-beijing.aliyuncs.com/word_guess/fonts/ZCOOLKuaiLe-Regular.woff2');
    this._loadFont('PressStart', 'https://fenger-bucket.oss-cn-beijing.aliyuncs.com/word_guess/fonts/PressStart2P-Regular.woff2');

    // 创建并播放 BGM（iOS 支持自动播放，无需等待用户点击）
    this.playBgm();
  },

  /** 小程序切后台时暂停 BGM */
  onHide() {
    this.pauseBgm();
  },

  /** 小程序切回前台时恢复 BGM */
  onShow() {
    this.resumeBgm();
  }
});
