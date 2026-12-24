// BGM（ループ再生・画面ごとの曲の切り替え: タイトル・通常戦闘・ボス戦・リザルト）
// 曲のファイルと設定は CONFIG.bgm に分けてある（曲を替えるときは url と name を書き換えるだけ）
// 音の仕組みは効果音（Sound）と同じ Web Audio。OGG の中の「ループ位置」（LOOPSTART・LOOPLENGTH）を読んで、
// イントロのあと曲の途中へ戻して、切れ目なく繰り返す。ファイルが読めない時は無音のまま（ゲームは止めない）
const Bgm = {
  master: null,         // 全体の音量（音OFFのときは0）
  cache: {},            // 名前 → 読み込んだ曲（{ buffer, loopStart, loopEnd }）・失敗は null
  loading: {},          // 読み込み中の Promise
  cur: null,            // 今鳴っている曲: { name, src, gain }
  mode: null,           // 'title' | 'main' | 'boss' | 'result' | null（止める）
  pending: 0,            // 切り替え待ちの番号（読み込みが遅れたときに古い指示を捨てる）
  vol: 1,                // BGMの音量（設定。0〜1）
  duck: 1,               // 一時的に下げる倍率（ポーズ中は下げる。1 = そのまま）

  // Web Audio の準備（効果音と同じ AudioContext を使う）
  ready() {
    Sound.ensure();
    if (!Sound.ac) return false;
    if (!this.master) {
      this.master = Sound.ac.createGain();
      this.master.gain.value = 0;
      this.master.connect(Sound.ac.destination);
    }
    return true;
  },

  // OGG の中の Vorbis コメントから、ループ位置（サンプル数）を読む。無ければ曲全体を繰り返す
  parseLoop(bytes) {
    const text = new TextDecoder('latin1').decode(bytes);
    const num = (key) => {
      const m = new RegExp(`${key}=(\\d+)`, 'i').exec(text);
      return m ? Number(m[1]) : null;
    };
    // ファイルのサンプルレート（Vorbis の識別ヘッダ: 0x01 "vorbis" version(4) channels(1) rate(4)）
    const id = text.indexOf('\u0001vorbis');
    if (id < 0) return null;
    const rate = bytes[id + 12] | (bytes[id + 13] << 8) | (bytes[id + 14] << 16) | (bytes[id + 15] << 24);
    const start = num('LOOPSTART');
    if (start === null || !rate) return null;
    let end = num('LOOPLENGTH');
    end = end !== null ? start + end : num('LOOPEND');
    if (end === null) return null;
    return { start: start / rate, end: end / rate };
  },

  // OGG（Vorbis）を鳴らせる端末か
  canOgg() {
    try { return new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== ''; } catch (e) { return true; }
  },

  // 1つのファイルを読む。altLoop（サンプル数）があれば、それをループ位置に使う（無ければ OGG の中から読む）
  async fetchTrack(url, altLoop) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url);
    const buf = await r.arrayBuffer();
    const loop = altLoop
      ? { start: altLoop[0] / 44100, end: altLoop[1] / 44100 }
      : this.parseLoop(new Uint8Array(buf.slice(0)));
    const audio = await Sound.ac.decodeAudioData(buf);
    return { buffer: audio, loopStart: loop ? loop.start : 0, loopEnd: loop ? loop.end : audio.duration };
  },

  // 曲を読み込む（一度読んだら使い回す）
  load(name) {
    if (name in this.cache) return Promise.resolve(this.cache[name]);
    if (this.loading[name]) return this.loading[name];
    // 「file://」（ファイルを直接開いた時）は音源を読めないので、読みに行かず無音にする
    if (location.protocol === 'file:') { this.cache[name] = null; return Promise.resolve(null); }
    const C = CONFIG.bgm[name];
    // OGG を鳴らせない端末では MP3 を使う。判定が外れることもあるので、片方が失敗したら、もう片方も試す
    const order = C.alt ? (this.canOgg() ? [C.url, C.alt] : [C.alt, C.url]) : [C.url];
    this.loading[name] = (async () => {
      let track = null;          // どちらも読めなければ無音
      for (const url of order) {
        try {
          track = await this.fetchTrack(url, url === C.alt ? C.altLoop : null);
          break;
        } catch (e) { /* 次の候補へ */ }
      }
      this.cache[name] = track;
      return track;
    })();
    return this.loading[name];
  },

  // 曲を切り替える（今の曲はフェードアウト、新しい曲はフェードイン）
  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (!this.ready()) return;
    const id = ++this.pending;
    if (mode === null) { this.fadeOutCurrent(); return; }
    this.load(mode).then((track) => {
      if (id !== this.pending) return;     // もっと新しい指示が来ていたら、これは捨てる
      if (!track) return;
      this.fadeOutCurrent();
      this.start(mode, track);
    });
  },

  start(name, track) {
    const ac = Sound.ac;
    const src = ac.createBufferSource();
    const gain = ac.createGain();
    src.buffer = track.buffer;
    src.loop = true;
    src.loopStart = track.loopStart;
    src.loopEnd = track.loopEnd;
    gain.gain.setValueAtTime(0, ac.currentTime);
    gain.gain.linearRampToValueAtTime(1, ac.currentTime + CONFIG.bgm.fadeSec);
    src.connect(gain).connect(this.master);
    src.start(0);
    this.cur = { name, src, gain };
  },

  fadeOutCurrent() {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    const ac = Sound.ac;
    c.gain.gain.cancelScheduledValues(ac.currentTime);
    c.gain.gain.setValueAtTime(c.gain.gain.value, ac.currentTime);
    c.gain.gain.linearRampToValueAtTime(0, ac.currentTime + CONFIG.bgm.fadeSec);
    c.src.stop(ac.currentTime + CONFIG.bgm.fadeSec + 0.05);
  },

  // 毎フレーム: 音OFFなら全体を0に（効果音と連動）
  update() {
    if (!this.master || !Sound.ac) return;
    const v = Sound.enabled ? CONFIG.bgm.volume * this.vol * this.duck : 0;
    this.master.gain.setTargetAtTime(v, Sound.ac.currentTime, 0.05);
  },
};
