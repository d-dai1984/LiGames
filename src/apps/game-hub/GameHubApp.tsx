import { useCockpitStore } from '../../store/useCockpitStore';

function GiraffeAvatarSvg() {
  return (
    <svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      {/* Cute flat giraffe bust matching reference avatar */}
      <circle cx="32" cy="32" r="32" fill="#F7C331" />
      {/* Ossicones */}
      <line
        x1="25"
        y1="19"
        x2="22"
        y2="11"
        stroke="#8C5327"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="21.5" cy="10" r="3.4" fill="#6E3E19" />
      <line
        x1="39"
        y1="19"
        x2="42"
        y2="11"
        stroke="#8C5327"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="42.5" cy="10" r="3.4" fill="#6E3E19" />
      {/* Ears */}
      <ellipse cx="17" cy="24" rx="6.5" ry="3.8" transform="rotate(-18 17 24)" fill="#F9AE24" />
      <ellipse cx="47" cy="24" rx="6.5" ry="3.8" transform="rotate(18 47 24)" fill="#F9AE24" />
      {/* Neck */}
      <rect x="24" y="38" width="16" height="26" rx="8" fill="#F9AE24" />
      <circle cx="29" cy="50" r="3.5" fill="#8C5327" />
      <circle cx="36" cy="56" r="2.8" fill="#8C5327" />
      {/* Head */}
      <rect x="19" y="18" width="26" height="26" rx="13" fill="#FFD147" />
      {/* Muzzle */}
      <ellipse cx="32" cy="36" rx="10" ry="6.5" fill="#FFF3C8" />
      {/* Eyes */}
      <circle cx="26.5" cy="28" r="2.4" fill="#3A2313" />
      <circle cx="37.5" cy="28" r="2.4" fill="#3A2313" />
      {/* Cheeks */}
      <circle cx="22.5" cy="33" r="2.5" fill="#FF8DA1" opacity="0.7" />
      <circle cx="41.5" cy="33" r="2.5" fill="#FF8DA1" opacity="0.7" />
      {/* Smile */}
      <path
        d="M28.5 36.2 Q32 39.4 35.5 36.2"
        fill="none"
        stroke="#3A2313"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function HeroSavannaSceneSvg() {
  return (
    <svg
      className="hub-hero-scene"
      viewBox="0 0 1120 340"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {/* Bright Sky Cyan */}
      <rect width="1120" height="340" fill="#3CCBE0" />

      {/* Puffy Flat White Clouds */}
      <g fill="#FFFFFF">
        <circle cx="96" cy="94" r="34" />
        <circle cx="136" cy="84" r="44" />
        <circle cx="182" cy="98" r="32" />
        <rect x="64" y="96" width="146" height="36" rx="18" />

        <circle cx="910" cy="64" r="30" />
        <circle cx="954" cy="54" r="42" />
        <circle cx="1004" cy="66" r="34" />
        <circle cx="1046" cy="76" r="28" />
        <rect x="880" y="64" width="194" height="38" rx="19" />

        <circle cx="520" cy="34" r="22" opacity="0.92" />
        <circle cx="550" cy="28" r="28" opacity="0.92" />
        <circle cx="582" cy="36" r="20" opacity="0.92" />
      </g>

      {/* Layered Rolling Lime Hills */}
      <path
        d="M-40 240 Q210 142 480 220 T1160 184 L1160 360 L-40 360 Z"
        fill="#A8DC3B"
      />
      <path
        d="M-40 272 Q290 170 640 238 T1160 218 L1160 360 L-40 360 Z"
        fill="#88C417"
      />
      <path
        d="M-40 304 Q380 248 760 288 T1160 274 L1160 360 L-40 360 Z"
        fill="#73B512"
      />

      {/* Playful Golden & Mint Pollen Dots on Hills */}
      <circle cx="315" cy="242" r="5" fill="#DDF57A" />
      <circle cx="352" cy="276" r="4" fill="#F7C331" />
      <circle cx="776" cy="248" r="5" fill="#DDF57A" />
      <circle cx="820" cy="286" r="4" fill="#F7C331" />
      <circle cx="490" cy="306" r="5" fill="#B8EC4A" />

      {/* Flat Cartoon Giraffe Peeking from Left (Inspired by Reference Hero) */}
      <g transform="translate(52, 74)">
        {/* Back/Body */}
        <rect x="0" y="168" width="142" height="106" rx="48" fill="#F7C331" />
        {/* Neck */}
        <path d="M84 62 L138 62 L148 228 L76 228 Z" fill="#F7C331" />
        {/* Mane */}
        <circle cx="84" cy="84" r="7" fill="#8C5327" />
        <circle cx="82" cy="108" r="7" fill="#8C5327" />
        <circle cx="80" cy="132" r="7" fill="#8C5327" />
        <circle cx="78" cy="156" r="7" fill="#8C5327" />
        {/* Cocoa Spots */}
        <circle cx="116" cy="108" r="12" fill="#8C5327" />
        <circle cx="102" cy="152" r="14" fill="#8C5327" />
        <circle cx="126" cy="196" r="13" fill="#8C5327" />
        <circle cx="52" cy="212" r="18" fill="#8C5327" />
        <circle cx="86" cy="242" r="14" fill="#8C5327" />
        {/* Ossicones */}
        <line
          x1="96"
          y1="30"
          x2="86"
          y2="6"
          stroke="#8C5327"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <circle cx="85" cy="4" r="7.5" fill="#6E3E19" />
        <line
          x1="120"
          y1="26"
          x2="124"
          y2="2"
          stroke="#8C5327"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <circle cx="125" cy="0" r="7.5" fill="#6E3E19" />
        {/* Ear */}
        <ellipse cx="80" cy="42" rx="16" ry="9" transform="rotate(-24 80 42)" fill="#F7C331" />
        {/* Head */}
        <rect x="86" y="24" width="84" height="48" rx="24" fill="#F7C331" />
        <circle cx="152" cy="52" r="14" fill="#FFD966" />
        {/* Eye & Rosy Cheek */}
        <circle cx="124" cy="44" r="4.5" fill="#3A2313" />
        <circle cx="136" cy="54" r="6" fill="#FF8DA1" opacity="0.65" />
        {/* Happy Smile */}
        <path
          d="M144 56 Q152 63 160 56"
          fill="none"
          stroke="#3A2313"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </g>

      {/* Flat Cartoon Lavender-Grey Elephant Peeking from Right */}
      <g transform="translate(838, 92)">
        {/* Legs */}
        <rect x="132" y="168" width="38" height="72" rx="16" fill="#9FA2B2" />
        <rect x="188" y="168" width="38" height="72" rx="16" fill="#B2B4C2" />
        {/* Round Body */}
        <rect x="92" y="64" width="164" height="128" rx="62" fill="#B2B4C2" />
        {/* Head */}
        <circle cx="114" cy="96" r="56" fill="#B2B4C2" />
        {/* Big Floppy Ear */}
        <ellipse cx="158" cy="92" rx="40" ry="50" fill="#C4C6D4" />
        <ellipse cx="158" cy="96" rx="24" ry="32" fill="#E5889E" opacity="0.45" />
        {/* Curled Trunk */}
        <path
          d="M72 106 C38 110 22 146 50 156 C68 162 76 146 66 136"
          fill="none"
          stroke="#B2B4C2"
          strokeWidth="22"
          strokeLinecap="round"
        />
        {/* Tusk */}
        <path d="M84 126 Q72 138 66 134" fill="none" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" />
        {/* Eye & Pink Cheek */}
        <circle cx="94" cy="88" r="4.8" fill="#3A2313" />
        <circle cx="106" cy="108" r="10" fill="#E5889E" opacity="0.72" />
        {/* Cute Smile */}
        <path
          d="M84 114 Q92 121 100 114"
          fill="none"
          stroke="#3A2313"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>

      {/* Corner Dark-Green Tropical Leaves */}
      <g fill="#4A7E0A" opacity="0.88">
        <ellipse cx="18" cy="318" rx="46" ry="20" transform="rotate(-32 18 318)" />
        <ellipse cx="1102" cy="316" rx="50" ry="20" transform="rotate(28 1102 316)" />
      </g>
    </svg>
  );
}

function MicDiagnosticCardArt() {
  return (
    <svg viewBox="0 0 280 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="280" height="140" fill="#F7C331" />
      {/* Playful Rainbow Arcs (inspired by "Counting the stars") */}
      <path d="M-10 142 Q90 30 220 44" fill="none" stroke="#FF6B35" strokeWidth="26" strokeLinecap="round" />
      <path d="M18 152 Q112 56 236 68" fill="none" stroke="#1689FC" strokeWidth="24" strokeLinecap="round" />
      <path d="M48 160 Q138 82 252 92" fill="none" stroke="#88C417" strokeWidth="22" strokeLinecap="round" />
      {/* Cute Pink Star & Wireless Wave Mic */}
      <g transform="translate(186, 46)">
        <polygon
          points="0,-28 8,-9 28,-8 12,5 18,24 0,13 -18,24 -12,5 -28,-8 -8,-9"
          fill="#FF5C93"
        />
        <circle cx="0" cy="-1" r="6" fill="#FFFFFF" />
      </g>
      <g transform="translate(80, 48)">
        <polygon
          points="0,-16 5,-5 16,-4 7,3 10,14 0,8 -10,14 -7,3 -16,-4 -5,-5"
          fill="#88C417"
        />
      </g>
      <g transform="translate(148, 102)">
        <polygon
          points="0,-18 5,-6 18,-5 8,3 11,15 0,9 -11,15 -8,3 -18,-5 -5,-6"
          fill="#FF6B35"
        />
      </g>
      {/* Stylized Flat Mic Capsule */}
      <g transform="translate(36, 56)">
        <rect x="0" y="0" width="26" height="40" rx="13" fill="#FFFFFF" />
        <rect x="6" y="8" width="14" height="5" rx="2.5" fill="#3CCBE0" />
        <rect x="6" y="17" width="14" height="5" rx="2.5" fill="#3CCBE0" />
        <path d="M-5 24 A18 18 0 0 0 31 24" fill="none" stroke="#3A2313" strokeWidth="4" strokeLinecap="round" />
        <line x1="13" y1="42" x2="13" y2="52" stroke="#3A2313" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function TouchStageCardArt() {
  return (
    <svg viewBox="0 0 280 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="280" height="140" fill="#1689FC" />
      {/* Subtle Concentric Touch Ripples */}
      <circle cx="140" cy="74" r="62" fill="#329BFF" />
      <circle cx="140" cy="74" r="46" fill="#4CA9FF" />
      {/* Cute Geometric Cat Head (inspired by "Where is the cat?") */}
      <g transform="translate(140, 76)">
        {/* Ears */}
        <polygon points="-36,-14 -32,-46 -8,-28" fill="#FF6B35" />
        <polygon points="36,-14 32,-46 8,-28" fill="#FF6B35" />
        <polygon points="-28,-18 -26,-36 -13,-26" fill="#F7C331" />
        <polygon points="28,-18 26,-36 13,-26" fill="#F7C331" />
        {/* Head */}
        <ellipse cx="0" cy="2" rx="40" ry="34" fill="#F7C331" />
        {/* Orange Forehead Patches */}
        <path d="M-38,-4 Q-20,-34 0,-32 L0,2 L-38,2 Z" fill="#FF6B35" opacity="0.92" />
        <path d="M38,-4 Q20,-34 0,-32 L0,2 L38,2 Z" fill="#FF8533" opacity="0.88" />
        {/* Cream Lower Face */}
        <ellipse cx="0" cy="14" rx="28" ry="18" fill="#FFD966" />
        {/* Eyes */}
        <circle cx="-14" cy="-2" r="4.2" fill="#3A2313" />
        <circle cx="14" cy="-2" r="4.2" fill="#3A2313" />
        {/* Nose & Whiskers */}
        <polygon points="0,8 -6,2 6,2" fill="#3A2313" />
        <path d="M-7,13 Q0,18 7,13" fill="none" stroke="#3A2313" strokeWidth="2.8" strokeLinecap="round" />
        <line x1="-22" y1="7" x2="-38" y2="5" stroke="#3A2313" strokeWidth="2.6" strokeLinecap="round" />
        <line x1="-22" y1="14" x2="-36" y2="16" stroke="#3A2313" strokeWidth="2.6" strokeLinecap="round" />
        <line x1="22" y1="7" x2="38" y2="5" stroke="#3A2313" strokeWidth="2.6" strokeLinecap="round" />
        <line x1="22" y1="14" x2="36" y2="16" stroke="#3A2313" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function ComingSoonCardArt() {
  return (
    <svg viewBox="0 0 280 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="280" height="140" fill="#E6F7DA" />
      <circle cx="52" cy="34" r="14" fill="#B5E430" opacity="0.55" />
      <circle cx="232" cy="38" r="18" fill="#3CCBE0" opacity="0.35" />
      <circle cx="220" cy="108" r="10" fill="#F7C331" opacity="0.7" />
      {/* Rolling Mini Hill */}
      <path d="M-10 118 Q140 72 290 118 L290 150 L-10 150 Z" fill="#A8DC3B" />
      {/* Cute Bear Peeking (inspired by Reference Screen 3) */}
      <g transform="translate(140, 82)">
        <circle cx="-26" cy="-26" r="14" fill="#9C6234" />
        <circle cx="26" cy="-26" r="14" fill="#9C6234" />
        <circle cx="-26" cy="-26" r="7" fill="#D59A6A" />
        <circle cx="26" cy="-26" r="7" fill="#D59A6A" />
        <circle cx="0" cy="0" r="34" fill="#A66A3A" />
        <ellipse cx="0" cy="8" rx="17" ry="13" fill="#F3C892" />
        <circle cx="-12" cy="-5" r="3.6" fill="#3A2313" />
        <circle cx="12" cy="-5" r="3.6" fill="#3A2313" />
        <circle cx="-21" cy="5" r="5" fill="#FF8DA1" opacity="0.6" />
        <circle cx="21" cy="5" r="5" fill="#FF8DA1" opacity="0.6" />
        <ellipse cx="0" cy="3" rx="5" ry="3.5" fill="#3A2313" />
        <path d="M-6,10 Q0,15 6,10" fill="none" stroke="#3A2313" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function GameHubApp() {
  const openApp = (appId: 'decibel-zoo' | 'mic-verifier' | 'hardware-stage') => {
    useCockpitStore.getState().setActiveAppId(appId);
  };

  return (
    <div className="game-hub-viewport">
      <div className="game-hub-root" aria-label="理想座舱卡通游戏大厅">
        <div className="hub-inner">
          {/* Greeting Header */}
          <header className="hub-header">
            <div className="hub-greeting">
              <div className="hub-avatar-ring">
                <GiraffeAvatarSvg />
              </div>
              <div className="hub-greeting-text">
                <h1 className="hub-hello">Hello, 理想座舱玩家!</h1>
                <p className="hub-tagline">选一款轻松解压的小游戏，全家一起嗨翻座舱</p>
              </div>
            </div>

            <div className="hub-status-pill">
              <span className="hub-status-dot" />
              <span>驻车休闲模式 · 多屏自适应就绪</span>
            </div>
          </header>

          {/* Main Hub Body: Hero + Secondary Tools/Games */}
          <div className="hub-body">
            {/* Featured Hero Banner ("Puzzle Game" inspired) */}
            <section className="hub-hero-card" aria-label="推荐主推游戏：分贝疯狂动物园">
              <HeroSavannaSceneSvg />
              <div className="hub-hero-content">
                <span className="hub-hero-badge">
                  🦫 车机全景 & 手机横竖屏通玩 · 直接开麦 / 扫码无线麦
                </span>
                <h2 className="hub-hero-title">分贝疯狂动物园</h2>
                <p className="hub-hero-subtitle">
                  新增咆哮土拨鼠 · 贴脸反差萌 · 6K三宠同台 · 隐藏触控彩蛋
                </p>
                <button
                  type="button"
                  className="toon-btn toon-btn-white hub-hero-cta"
                  onClick={() => openApp('decibel-zoo')}
                >
                  开始解压!
                </button>
              </div>
            </section>

            {/* Secondary Cards ("Best for today" / 更多座舱应用与工具) */}
            <section className="hub-secondary-section" aria-label="更多座舱应用与工具">
              <div className="hub-section-header">
                <h2 className="hub-section-title">更多座舱应用与工具</h2>
                <div className="hub-indicator-track" aria-hidden="true">
                  <div className="hub-indicator-bar" />
                </div>
              </div>

              <div className="hub-cards-grid">
                <article className="hub-card">
                  <div className="hub-card-art hub-card-art-yellow">
                    <MicDiagnosticCardArt />
                  </div>
                  <div className="hub-card-copy">
                    <h3 className="hub-card-title">无线麦与座舱诊断</h3>
                    <p className="hub-card-desc">
                      扫码三线连通实测、实时分贝波形与车机环境自检
                    </p>
                  </div>
                  <button
                    type="button"
                    className="toon-btn toon-btn-white hub-card-btn"
                    onClick={() => openApp('mic-verifier')}
                  >
                    进入诊断
                  </button>
                </article>

                <article className="hub-card">
                  <div className="hub-card-art hub-card-art-blue">
                    <TouchStageCardArt />
                  </div>
                  <div className="hub-card-copy">
                    <h3 className="hub-card-title">3D 全景触控实验室</h3>
                    <p className="hub-card-desc">
                      180Hz 多指分屏触控与 29&quot; 6K 全景舞台性能压测
                    </p>
                  </div>
                  <button
                    type="button"
                    className="toon-btn toon-btn-white hub-card-btn"
                    onClick={() => openApp('hardware-stage')}
                  >
                    打开体验
                  </button>
                </article>

                <article className="hub-card">
                  <div className="hub-card-art hub-card-art-mint">
                    <ComingSoonCardArt />
                  </div>
                  <div className="hub-card-copy">
                    <h3 className="hub-card-title">更多车载小游戏 · 敬请期待</h3>
                    <p className="hub-card-desc">
                      基于同一套座舱多应用底座，持续扩充亲子互动玩法
                    </p>
                  </div>
                  <button
                    type="button"
                    className="toon-btn toon-btn-cream hub-card-btn"
                    disabled
                  >
                    即将上线
                  </button>
                </article>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
