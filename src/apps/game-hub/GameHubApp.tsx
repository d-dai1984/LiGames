import { useMemo, useState } from 'react';
import type {
  CockpitAppId,
  MiniGameCategoryId,
  PlayableMiniGameManifest,
} from '../../foundation/types';
import { useCockpitStore } from '../../store/useCockpitStore';
import {
  filterMiniGamesByCategory,
  getPlayableMiniGames,
  MINI_GAME_CATEGORIES,
} from '../registry';
import { AboutCreatorModal } from './AboutCreatorModal';

function GiraffeAvatarSvg() {
  return (
    <svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#F7C331" />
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
      <ellipse
        cx="17"
        cy="24"
        rx="6.5"
        ry="3.8"
        transform="rotate(-18 17 24)"
        fill="#F9AE24"
      />
      <ellipse
        cx="47"
        cy="24"
        rx="6.5"
        ry="3.8"
        transform="rotate(18 47 24)"
        fill="#F9AE24"
      />
      <rect x="24" y="38" width="16" height="26" rx="8" fill="#F9AE24" />
      <circle cx="29" cy="50" r="3.5" fill="#8C5327" />
      <circle cx="36" cy="56" r="2.8" fill="#8C5327" />
      <rect x="19" y="18" width="26" height="26" rx="13" fill="#FFD147" />
      <ellipse cx="32" cy="36" rx="10" ry="6.5" fill="#FFF3C8" />
      <circle cx="26.5" cy="28" r="2.4" fill="#3A2313" />
      <circle cx="37.5" cy="28" r="2.4" fill="#3A2313" />
      <circle cx="22.5" cy="33" r="2.5" fill="#FF8DA1" opacity="0.7" />
      <circle cx="41.5" cy="33" r="2.5" fill="#FF8DA1" opacity="0.7" />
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

function AboutMeIconSvg() {
  return (
    <svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true">
      <circle cx="14" cy="14" r="13" fill="#F7C331" />
      <circle cx="14" cy="11" r="4.5" fill="#3A2313" />
      <path
        d="M6.8 22 C8.2 17.8 11 16.2 14 16.2 C17 16.2 19.8 17.8 21.2 22"
        fill="#3A2313"
      />
    </svg>
  );
}

function DecibelZooCoverArt() {
  return (
    <svg
      className="hub-cover-svg"
      viewBox="0 0 720 320"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="720" height="320" fill="#3CCBE0" />
      <g fill="#FFFFFF">
        <circle cx="78" cy="78" r="28" />
        <circle cx="112" cy="68" r="36" />
        <circle cx="150" cy="80" r="26" />
        <rect x="52" y="78" width="122" height="30" rx="15" />

        <circle cx="576" cy="58" r="24" />
        <circle cx="610" cy="48" r="34" />
        <circle cx="648" cy="58" r="26" />
        <rect x="554" y="58" width="120" height="28" rx="14" />
      </g>
      <path
        d="M-30 228 Q160 144 360 206 T750 182 L750 340 L-30 340 Z"
        fill="#A8DC3B"
      />
      <path
        d="M-30 258 Q210 178 440 232 T750 214 L750 340 L-30 340 Z"
        fill="#88C417"
      />
      <path
        d="M-30 288 Q260 242 520 274 T750 264 L750 340 L-30 340 Z"
        fill="#73B512"
      />
      <g
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.72"
      >
        <path d="M294 128 Q276 154 294 180" />
        <path d="M276 114 Q252 154 276 194" opacity="0.55" />
        <path d="M426 128 Q444 154 426 180" />
        <path d="M444 114 Q468 154 444 194" opacity="0.55" />
      </g>
      <g transform="translate(26, 78)">
        <rect x="0" y="152" width="112" height="90" rx="38" fill="#F7C331" />
        <path d="M64 56 L108 56 L116 200 L58 200 Z" fill="#F7C331" />
        <circle cx="92" cy="96" r="10" fill="#8C5327" />
        <circle cx="80" cy="134" r="12" fill="#8C5327" />
        <circle cx="48" cy="186" r="14" fill="#8C5327" />
        <line
          x1="74"
          y1="28"
          x2="66"
          y2="8"
          stroke="#8C5327"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="65" cy="6" r="6" fill="#6E3E19" />
        <line
          x1="96"
          y1="26"
          x2="100"
          y2="6"
          stroke="#8C5327"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="101" cy="4" r="6" fill="#6E3E19" />
        <ellipse
          cx="60"
          cy="38"
          rx="13"
          ry="7.5"
          transform="rotate(-24 60 38)"
          fill="#F7C331"
        />
        <rect x="66" y="22" width="70" height="40" rx="20" fill="#F7C331" />
        <circle cx="120" cy="45" r="12" fill="#FFD966" />
        <circle cx="98" cy="39" r="3.8" fill="#3A2313" />
        <circle cx="108" cy="47" r="5" fill="#FF8DA1" opacity="0.68" />
        <path
          d="M114 48 Q121 54 128 48"
          fill="none"
          stroke="#3A2313"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </g>
      <g transform="translate(360, 178)">
        <ellipse cx="0" cy="68" rx="66" ry="52" fill="#C68B59" />
        <ellipse cx="0" cy="78" rx="44" ry="38" fill="#E8C39E" />
        <circle cx="-42" cy="-38" r="15" fill="#9A6237" />
        <circle cx="42" cy="-38" r="15" fill="#9A6237" />
        <circle cx="-42" cy="-38" r="7" fill="#E8C39E" />
        <circle cx="42" cy="-38" r="7" fill="#E8C39E" />
        <ellipse cx="0" cy="-6" rx="58" ry="50" fill="#C68B59" />
        <ellipse cx="0" cy="12" rx="34" ry="24" fill="#F7E3C6" />
        <circle cx="-22" cy="-16" r="10" fill="#FFFFFF" />
        <circle cx="22" cy="-16" r="10" fill="#FFFFFF" />
        <circle cx="-20" cy="-16" r="4.8" fill="#3A2313" />
        <circle cx="20" cy="-16" r="4.8" fill="#3A2313" />
        <circle cx="-38" cy="6" r="8" fill="#FF8DA1" opacity="0.6" />
        <circle cx="38" cy="6" r="8" fill="#FF8DA1" opacity="0.6" />
        <ellipse cx="0" cy="-1" rx="7" ry="4.5" fill="#3A2313" />
        <ellipse cx="0" cy="20" rx="19" ry="17" fill="#7C1D26" />
        <ellipse cx="0" cy="28" rx="12" ry="7" fill="#FF6B8B" />
        <rect x="-8" y="4" width="7" height="9" rx="2" fill="#FFFFFF" />
        <rect x="1" y="4" width="7" height="9" rx="2" fill="#FFFFFF" />
        <ellipse
          cx="-44"
          cy="52"
          rx="14"
          ry="10"
          transform="rotate(-24 -44 52)"
          fill="#9A6237"
        />
        <ellipse
          cx="44"
          cy="52"
          rx="14"
          ry="10"
          transform="rotate(24 44 52)"
          fill="#9A6237"
        />
      </g>
      <g transform="translate(514, 96)">
        <rect x="92" y="138" width="32" height="62" rx="14" fill="#9FA2B2" />
        <rect x="138" y="138" width="32" height="62" rx="14" fill="#B2B4C2" />
        <rect x="64" y="54" width="134" height="106" rx="52" fill="#B2B4C2" />
        <circle cx="84" cy="80" r="46" fill="#B2B4C2" />
        <ellipse cx="122" cy="78" rx="34" ry="42" fill="#C4C6D4" />
        <ellipse cx="122" cy="82" rx="20" ry="26" fill="#E5889E" opacity="0.45" />
        <path
          d="M50 88 C22 92 10 120 34 128 C48 132 54 120 46 112"
          fill="none"
          stroke="#B2B4C2"
          strokeWidth="18"
          strokeLinecap="round"
        />
        <path
          d="M60 104 Q50 114 45 110"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <circle cx="68" cy="74" r="4" fill="#3A2313" />
        <circle cx="78" cy="90" r="8" fill="#E5889E" opacity="0.72" />
      </g>
    </svg>
  );
}

function AngryLiziCoverArt() {
  return (
    <svg
      className="hub-cover-svg"
      viewBox="0 0 720 320"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {/* Bright Adventure Sky */}
      <rect width="720" height="320" fill="#3FA9E6" />

      {/* Smiling Warm Cartoon Sun (inspired by lizi.sparkstation.cn) */}
      <g transform="translate(104, 72)">
        <circle cx="0" cy="0" r="44" fill="#FFF3B0" opacity="0.35" />
        <circle cx="0" cy="0" r="30" fill="#FFDA48" />
        <circle cx="-9" cy="-4" r="3" fill="#73391E" />
        <circle cx="9" cy="-4" r="3" fill="#73391E" />
        <path
          d="M-7 6 Q0 13 7 6"
          fill="none"
          stroke="#73391E"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>

      {/* Puffy Clouds */}
      <g fill="#FFFFFF" opacity="0.92">
        <circle cx="422" cy="64" r="22" />
        <circle cx="452" cy="54" r="30" />
        <circle cx="486" cy="64" r="22" />
        <rect x="402" y="62" width="104" height="24" rx="12" />
      </g>

      {/* Rolling Meadow Hills */}
      <path
        d="M-30 236 Q180 186 380 228 T750 212 L750 340 L-30 340 Z"
        fill="#A8DC3B"
      />
      <path
        d="M-30 266 Q240 228 480 258 T750 248 L750 340 L-30 340 Z"
        fill="#88C417"
      />

      {/* Left Wooden Y-Slingshot */}
      <g transform="translate(128, 178)">
        <rect x="-10" y="34" width="20" height="72" rx="8" fill="#7C4722" />
        <path
          d="M-4 40 L-30 -16"
          stroke="#8C5327"
          strokeWidth="18"
          strokeLinecap="round"
        />
        <path
          d="M4 40 L30 -16"
          stroke="#A66A3A"
          strokeWidth="18"
          strokeLinecap="round"
        />
        <path
          d="M-28 -12 Q-6 2 28 -12"
          fill="none"
          stroke="#3A2313"
          strokeWidth="6"
          strokeLinecap="round"
        />
      </g>

      {/* Parabolic Launch Trajectory Dots */}
      <path
        d="M154 166 Q306 46 476 142"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="6"
        strokeDasharray="2 18"
        strokeLinecap="round"
      />

      {/* Mid-Air Hero: Brown-Hat Lizi ("棕帽理子") */}
      <g transform="translate(332, 114) rotate(-8)">
        {/* Speed Lines */}
        <line
          x1="-64"
          y1="-8"
          x2="-42"
          y2="-4"
          stroke="#FFFFFF"
          strokeWidth="5"
          strokeLinecap="round"
          opacity="0.85"
        />
        <line
          x1="-70"
          y1="10"
          x2="-44"
          y2="10"
          stroke="#FFE680"
          strokeWidth="5"
          strokeLinecap="round"
          opacity="0.85"
        />
        {/* Round Orange-Gold Body */}
        <circle cx="0" cy="4" r="36" fill="#FF8720" />
        <ellipse cx="4" cy="18" rx="22" ry="15" fill="#FFE8B6" />
        {/* Signature Brown Cap ("棕帽") */}
        <path
          d="M-34 -10 C-30 -40 24 -44 36 -14 Z"
          fill="#7C4722"
        />
        <rect x="-12" y="-18" width="54" height="11" rx="5.5" fill="#5D3215" />
        {/* Determined Cute Eyes & Eyebrows */}
        <circle cx="-10" cy="4" r="7" fill="#FFFFFF" />
        <circle cx="14" cy="4" r="7" fill="#FFFFFF" />
        <circle cx="-8" cy="4" r="3.5" fill="#3A2313" />
        <circle cx="16" cy="4" r="3.5" fill="#3A2313" />
        <path
          d="M-20 -7 L-2 -1"
          stroke="#3A2313"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M24 -7 L6 -1"
          stroke="#3A2313"
          strokeWidth="5"
          strokeLinecap="round"
        />
        {/* Determined Smile */}
        <path
          d="M-2 17 Q5 22 12 17"
          fill="none"
          stroke="#3A2313"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </g>

      {/* Golden 3-Star Sparkle Accent */}
      <g transform="translate(414, 72)">
        <polygon
          points="0,-16 4.5,-5 16,-4 7,3.5 10,15 0,8.5 -10,15 -7,3.5 -16,-4 -4.5,-5"
          fill="#FFD43B"
        />
      </g>

      {/* Right Stacked Wooden & Stone Fortress + Rescue Cage */}
      <g transform="translate(500, 128)">
        {/* Stone Base Blocks */}
        <rect x="0" y="96" width="56" height="40" rx="8" fill="#8B9BB4" />
        <rect x="64" y="96" width="56" height="40" rx="8" fill="#9AA9C0" />
        <rect x="128" y="96" width="44" height="40" rx="8" fill="#8B9BB4" />
        {/* Wooden Beams & Pillars */}
        <rect x="10" y="34" width="16" height="62" rx="4" fill="#D28E49" />
        <rect x="104" y="34" width="16" height="62" rx="4" fill="#D28E49" />
        <rect x="0" y="20" width="132" height="16" rx="5" fill="#E3A35D" />
        {/* Rescue Cage with Little Companion Inside */}
        <rect x="34" y="42" width="60" height="52" rx="8" fill="#526075" />
        <circle cx="64" cy="72" r="14" fill="#FF6B9D" />
        <circle cx="59" cy="70" r="2.4" fill="#3A2313" />
        <circle cx="69" cy="70" r="2.4" fill="#3A2313" />
        <line x1="48" y1="44" x2="48" y2="92" stroke="#DCE5F2" strokeWidth="3.5" />
        <line x1="64" y1="44" x2="64" y2="92" stroke="#DCE5F2" strokeWidth="3.5" />
        <line x1="80" y1="44" x2="80" y2="92" stroke="#DCE5F2" strokeWidth="3.5" />
        {/* Top Wooden Flag Turret */}
        <polygon points="66,-18 28,20 104,20" fill="#FF6B35" />
      </g>
    </svg>
  );
}

function GestureChristmasTreeCoverArt() {
  return (
    <svg
      className="hub-cover-svg"
      viewBox="0 0 720 320"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {/* Cozy Snow Night Sky */}
      <rect width="720" height="320" fill="#133E30" />
      <circle cx="340" cy="148" r="130" fill="#1D5944" opacity="0.75" />

      {/* Falling Snow Dots */}
      <g fill="#FFFFFF" opacity="0.75">
        <circle cx="88" cy="76" r="5" />
        <circle cx="156" cy="120" r="4" />
        <circle cx="212" cy="64" r="6" />
        <circle cx="486" cy="72" r="5" />
        <circle cx="622" cy="96" r="6" />
        <circle cx="566" cy="148" r="4" />
        <circle cx="124" cy="196" r="4" />
      </g>

      {/* Rolling Snow Ground */}
      <path
        d="M-30 256 Q190 220 380 248 T750 236 L750 340 L-30 340 Z"
        fill="#E9F7F1"
      />
      <path
        d="M-30 278 Q240 254 480 274 T750 264 L750 340 L-30 340 Z"
        fill="#FFFFFF"
      />

      {/* Warm Golden Train Track Arc around Tree */}
      <ellipse
        cx="330"
        cy="266"
        rx="168"
        ry="24"
        fill="none"
        stroke="#F7C331"
        strokeWidth="6"
        strokeDasharray="12 10"
      />

      {/* Christmas Tree Trunk */}
      <rect x="308" y="222" width="44" height="46" rx="10" fill="#8C5327" />

      {/* Layered Flat Cartoon Christmas Tree */}
      <polygon points="330,118 214,236 446,236" fill="#1C7C54" />
      <polygon points="330,80 236,184 424,184" fill="#279B68" />
      <polygon points="330,48 262,132 398,132" fill="#3BC17E" />

      {/* Glowing Topper Star */}
      <g transform="translate(330, 44)">
        <circle cx="0" cy="0" r="24" fill="#F7C331" opacity="0.28" />
        <polygon
          points="0,-20 6,-6 20,-5 9,4 13,18 0,10 -13,18 -9,4 -20,-5 -6,-6"
          fill="#FFD43B"
        />
      </g>

      {/* Hanging Polaroid Photo Ornaments */}
      <g transform="translate(274, 150) rotate(-10)">
        <rect x="0" y="0" width="36" height="42" rx="5" fill="#FFFFFF" />
        <rect x="5" y="5" width="26" height="24" rx="3" fill="#3CCBE0" />
        <circle cx="18" cy="17" r="6" fill="#FFD147" />
      </g>
      <g transform="translate(352, 136) rotate(9)">
        <rect x="0" y="0" width="36" height="42" rx="5" fill="#FFFFFF" />
        <rect x="5" y="5" width="26" height="24" rx="3" fill="#FF8DA1" />
        <circle cx="18" cy="17" r="6" fill="#FFFFFF" />
      </g>

      {/* Warm Ornament Bulbs */}
      <circle cx="324" cy="108" r="8" fill="#FF6B35" />
      <circle cx="352" cy="204" r="9" fill="#F7C331" />
      <circle cx="292" cy="212" r="8" fill="#FF5C93" />
      <circle cx="388" cy="214" r="8" fill="#3CCBE0" />

      {/* Festive Gift Box under Tree */}
      <g transform="translate(184, 224)">
        <rect x="0" y="10" width="54" height="42" rx="8" fill="#FF4D5A" />
        <rect x="22" y="10" width="10" height="42" fill="#FFD43B" />
        <rect x="0" y="25" width="54" height="9" fill="#FFD43B" />
        <circle cx="21" cy="7" r="7" fill="#FFD43B" />
        <circle cx="33" cy="7" r="7" fill="#FFD43B" />
      </g>

      {/* Right-side Open Hand Gesture Icon with Sparkle Waves */}
      <g transform="translate(556, 166)">
        <circle cx="0" cy="0" r="56" fill="#FFFFFF" opacity="0.14" />
        <path
          d="M-36 -38 Q-54 -14 -48 16"
          fill="none"
          stroke="#FFD43B"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M38 -36 Q56 -12 50 18"
          fill="none"
          stroke="#FFD43B"
          strokeWidth="5"
          strokeLinecap="round"
        />
        {/* Flat Cartoon Hand */}
        <rect x="-24" y="-4" width="48" height="40" rx="20" fill="#FFE0BD" />
        <rect x="-24" y="-34" width="10" height="36" rx="5" fill="#FFE0BD" />
        <rect x="-11" y="-42" width="10" height="42" rx="5" fill="#FFE0BD" />
        <rect x="2" y="-40" width="10" height="40" rx="5" fill="#FFE0BD" />
        <rect x="15" y="-30" width="10" height="32" rx="5" fill="#FFE0BD" />
        <rect
          x="-36"
          y="-2"
          width="11"
          height="26"
          rx="5.5"
          transform="rotate(-32 -30 10)"
          fill="#FFE0BD"
        />
      </g>
    </svg>
  );
}

function GalaxyParticlesCoverArt() {
  return (
    <svg
      className="hub-cover-svg"
      viewBox="0 0 720 320"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {/* Cosmic Night Canvas */}
      <rect width="720" height="320" fill="#16133A" />
      <circle cx="360" cy="176" r="156" fill="#2A2066" opacity="0.7" />
      <circle cx="360" cy="166" r="96" fill="#3B2E8A" opacity="0.55" />

      {/* Nebula Spiral Ribbons */}
      <path
        d="M206 266 Q360 214 514 252"
        fill="none"
        stroke="#3CCBE0"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.65"
      />
      <path
        d="M242 214 Q360 174 478 206"
        fill="none"
        stroke="#F7C331"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.78"
      />
      <path
        d="M276 160 Q360 128 444 156"
        fill="none"
        stroke="#FF6B9D"
        strokeWidth="5"
        strokeLinecap="round"
        opacity="0.82"
      />
      <path
        d="M308 112 Q360 92 412 110"
        fill="none"
        stroke="#FFD43B"
        strokeWidth="4.5"
        strokeLinecap="round"
        opacity="0.9"
      />

      {/* Luminous Particle Tree Dots */}
      <g>
        <circle cx="360" cy="86" r="6" fill="#FFE680" />
        <circle cx="334" cy="116" r="6" fill="#3CCBE0" />
        <circle cx="386" cy="118" r="6" fill="#FF6B9D" />
        <circle cx="308" cy="154" r="7" fill="#F7C331" />
        <circle cx="358" cy="148" r="6" fill="#FFFFFF" />
        <circle cx="412" cy="156" r="7" fill="#3CCBE0" />
        <circle cx="276" cy="198" r="7.5" fill="#FF6B9D" />
        <circle cx="332" cy="192" r="7" fill="#F7C331" />
        <circle cx="392" cy="194" r="7" fill="#A8DC3B" />
        <circle cx="444" cy="200" r="7.5" fill="#FFE680" />
        <circle cx="240" cy="248" r="8" fill="#3CCBE0" />
        <circle cx="302" cy="242" r="7.5" fill="#FF6B9D" />
        <circle cx="362" cy="244" r="8" fill="#F7C331" />
        <circle cx="422" cy="242" r="7.5" fill="#3CCBE0" />
        <circle cx="480" cy="248" r="8" fill="#FF6B9D" />
      </g>

      {/* Four-Point Star Topper */}
      <g transform="translate(360, 58)">
        <circle cx="0" cy="0" r="24" fill="#FFD43B" opacity="0.28" />
        <path
          d="M0 -24 L6 -6 L24 0 L6 6 L0 24 L-6 6 L-24 0 L-6 -6 Z"
          fill="#FFF4C2"
        />
      </g>

      {/* Left Particle Firework Burst */}
      <g transform="translate(132, 118)" strokeLinecap="round">
        <line x1="0" y1="-34" x2="0" y2="-16" stroke="#FF6B9D" strokeWidth="5" />
        <line x1="0" y1="16" x2="0" y2="34" stroke="#FF6B9D" strokeWidth="5" />
        <line x1="-34" y1="0" x2="-16" y2="0" stroke="#3CCBE0" strokeWidth="5" />
        <line x1="16" y1="0" x2="34" y2="0" stroke="#3CCBE0" strokeWidth="5" />
        <line
          x1="-24"
          y1="-24"
          x2="-11"
          y2="-11"
          stroke="#F7C331"
          strokeWidth="5"
        />
        <line
          x1="11"
          y1="11"
          x2="24"
          y2="24"
          stroke="#F7C331"
          strokeWidth="5"
        />
        <line
          x1="24"
          y1="-24"
          x2="11"
          y2="-11"
          stroke="#A8DC3B"
          strokeWidth="5"
        />
        <line
          x1="-11"
          y1="11"
          x2="-24"
          y2="24"
          stroke="#A8DC3B"
          strokeWidth="5"
        />
        <circle cx="0" cy="0" r="6" fill="#FFFFFF" />
      </g>

      {/* Right Particle Firework Burst */}
      <g transform="translate(592, 110)" strokeLinecap="round">
        <line x1="0" y1="-28" x2="0" y2="-13" stroke="#F7C331" strokeWidth="4.5" />
        <line x1="0" y1="13" x2="0" y2="28" stroke="#F7C331" strokeWidth="4.5" />
        <line x1="-28" y1="0" x2="-13" y2="0" stroke="#FF6B9D" strokeWidth="4.5" />
        <line x1="13" y1="0" x2="28" y2="0" stroke="#FF6B9D" strokeWidth="4.5" />
        <line
          x1="-20"
          y1="-20"
          x2="-9"
          y2="-9"
          stroke="#3CCBE0"
          strokeWidth="4.5"
        />
        <line
          x1="9"
          y1="9"
          x2="20"
          y2="20"
          stroke="#3CCBE0"
          strokeWidth="4.5"
        />
        <circle cx="0" cy="0" r="5" fill="#FFFFFF" />
      </g>

      {/* Ambient Twinkles */}
      <g fill="#FFFFFF" opacity="0.8">
        <circle cx="84" cy="222" r="3.5" />
        <circle cx="178" cy="54" r="3" />
        <circle cx="518" cy="60" r="4" />
        <circle cx="642" cy="212" r="3.5" />
      </g>
    </svg>
  );
}

function MidnightBilliardsCoverArt() {
  return (
    <svg
      className="hub-cover-svg"
      viewBox="0 0 720 320"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {/* Rich Wood Rail Outer Frame */}
      <rect width="720" height="320" fill="#6F3C1E" />
      {/* Gold Inner Trim */}
      <rect
        x="26"
        y="24"
        width="668"
        height="272"
        rx="24"
        fill="#E2B257"
      />
      {/* Emerald Billiards Felt */}
      <rect x="36" y="34" width="648" height="252" rx="18" fill="#136F4F" />
      <ellipse cx="360" cy="160" rx="260" ry="102" fill="#18825E" opacity="0.55" />

      {/* Corner Pockets */}
      <g fill="#1B120C">
        <circle cx="44" cy="42" r="22" />
        <circle cx="676" cy="42" r="22" />
        <circle cx="44" cy="278" r="22" />
        <circle cx="676" cy="278" r="22" />
        <circle cx="360" cy="34" r="18" />
        <circle cx="360" cy="286" r="18" />
      </g>

      {/* Subtle Baulk Line */}
      <line
        x1="218"
        y1="34"
        x2="218"
        y2="286"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        opacity="0.22"
      />

      {/* Dashed Aiming Guide Line */}
      <line
        x1="234"
        y1="176"
        x2="452"
        y2="148"
        stroke="#FFFFFF"
        strokeWidth="4"
        strokeDasharray="10 9"
        strokeLinecap="round"
        opacity="0.82"
      />

      {/* Wooden Cue Stick aiming from Bottom-Left */}
      <g transform="translate(216, 178) rotate(-7.5)">
        <rect x="-220" y="-7" width="184" height="14" rx="7" fill="#D99B58" />
        <rect x="-220" y="-7" width="84" height="14" rx="7" fill="#3A2313" />
        <rect x="-40" y="-5" width="14" height="10" rx="3" fill="#FFF6DC" />
        <rect x="-28" y="-4.5" width="6" height="9" rx="2" fill="#3CCBE0" />
      </g>

      {/* Cue Ball */}
      <g transform="translate(234, 176)">
        <circle cx="4" cy="6" r="22" fill="#0B3B2A" opacity="0.4" />
        <circle cx="0" cy="0" r="22" fill="#FFFFFF" />
        <circle cx="-7" cy="-7" r="6" fill="#E6F4F1" />
      </g>

      {/* Clustered Billiard Balls + Black 8-Ball */}
      <g transform="translate(466, 146)">
        {/* Orange 5-Ball */}
        <circle cx="48" cy="-32" r="22" fill="#FF6B35" />
        <circle cx="48" cy="-32" r="9" fill="#FFFFFF" />
        {/* Blue 2-Ball */}
        <circle cx="52" cy="22" r="22" fill="#1689FC" />
        <circle cx="52" cy="22" r="9" fill="#FFFFFF" />
        {/* Yellow 1-Ball */}
        <circle cx="94" cy="-5" r="22" fill="#F7C331" />
        <circle cx="94" cy="-5" r="9" fill="#FFFFFF" />
        {/* Red 3-Ball */}
        <circle cx="96" cy="48" r="22" fill="#FF2442" />
        <circle cx="96" cy="48" r="9" fill="#FFFFFF" />
        {/* Hero Black 8-Ball */}
        <circle cx="4" cy="6" r="24" fill="#0B3B2A" opacity="0.45" />
        <circle cx="0" cy="0" r="24" fill="#1F1918" />
        <circle cx="0" cy="0" r="11" fill="#FFFFFF" />
        <text
          x="0"
          y="5"
          textAnchor="middle"
          fill="#1F1918"
          fontSize="15"
          fontWeight="900"
          fontFamily="sans-serif"
        >
          8
        </text>
      </g>
    </svg>
  );
}

function SkywhaleCoverArt() {
  return (
    <svg
      className="hub-cover-svg"
      viewBox="0 0 720 320"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {/* Twilight Sky */}
      <rect width="720" height="320" fill="#173D63" />

      {/* Sweeping Aurora Ribbons */}
      <path
        d="M-30 96 Q170 28 360 88 T750 56 L750 124 Q550 164 360 126 T-30 156 Z"
        fill="#3CCBE0"
        opacity="0.34"
      />
      <path
        d="M-30 72 Q220 12 420 68 T750 40 L750 86 Q520 116 340 88 T-30 110 Z"
        fill="#A8DC3B"
        opacity="0.28"
      />

      {/* Twinkling High-Altitude Stars */}
      <g fill="#FFF5C4" opacity="0.88">
        <circle cx="98" cy="54" r="3.5" />
        <circle cx="196" cy="42" r="4.5" />
        <circle cx="486" cy="48" r="4" />
        <circle cx="624" cy="68" r="5" />
      </g>

      {/* Distant Cloud Layer */}
      <g fill="#2C5E8A" opacity="0.65">
        <circle cx="104" cy="256" r="56" />
        <circle cx="182" cy="264" r="64" />
        <circle cx="566" cy="248" r="60" />
        <circle cx="652" cy="260" r="68" />
      </g>

      {/* Majestic Flat-Cartoon Skywhale */}
      <g transform="translate(360, 186)">
        {/* Tail Flukes */}
        <path
          d="M-168 10 C-214 -14 -242 -36 -228 -48 C-204 -54 -176 -32 -156 -8 Z"
          fill="#4A90C2"
        />
        <path
          d="M-168 12 C-216 28 -244 46 -232 58 C-206 62 -176 44 -154 24 Z"
          fill="#3575A8"
        />
        {/* Whale Main Body */}
        <path
          d="M-170 10 C-110 -58 62 -76 178 -16 C214 4 218 46 176 62 C78 96 -74 78 -170 10 Z"
          fill="#58A4D6"
        />
        {/* Warm Cream Belly */}
        <path
          d="M-74 44 C26 84 148 74 188 46 C172 64 96 86 -20 68 C-44 64 -62 56 -74 44 Z"
          fill="#DDF3FF"
        />
        {/* Gentle Side Fin */}
        <path
          d="M28 24 C10 66 -26 82 -44 74 C-32 48 -14 26 28 24 Z"
          fill="#3575A8"
        />
        {/* Glowing Bioluminescent Spots */}
        <circle cx="96" cy="-16" r="5.5" fill="#FFF3B0" />
        <circle cx="62" cy="-24" r="4.5" fill="#FFF3B0" />
        <circle cx="24" cy="-26" r="4" fill="#A8DC3B" />
        <circle cx="-22" cy="-18" r="4.5" fill="#FFF3B0" />
        {/* Kind Eye */}
        <circle cx="146" cy="10" r="5.5" fill="#16293E" />
        <circle cx="148" cy="8" r="2" fill="#FFFFFF" />
      </g>

      {/* Little Red Fox Leaping Across the Whale's Back! */}
      <g transform="translate(362, 108)">
        {/* Fluffy Tail with White Tip */}
        <path
          d="M-14 6 C-42 -4 -52 14 -36 22 C-24 28 -10 18 -4 12 Z"
          fill="#FF6B35"
        />
        <circle cx="-41" cy="14" r="7" fill="#FFF8EC" />
        {/* Leaping Body */}
        <ellipse
          cx="2"
          cy="8"
          rx="20"
          ry="12"
          transform="rotate(-14 2 8)"
          fill="#FF6B35"
        />
        {/* Head & Pointy Fox Ears */}
        <polygon points="10,-16 14,-30 22,-16" fill="#FF6B35" />
        <polygon points="22,-18 30,-30 34,-14" fill="#FF6B35" />
        <circle cx="23" cy="-8" r="14" fill="#FF6B35" />
        <ellipse cx="29" cy="-4" rx="9" ry="6" fill="#FFF8EC" />
        <circle cx="26" cy="-10" r="2.4" fill="#3A2313" />
        <circle cx="36" cy="-6" r="2.4" fill="#3A2313" />
      </g>

      {/* Bright Dawn Cloud Sea Foreground */}
      <g fill="#FFFFFF" opacity="0.92">
        <circle cx="72" cy="306" r="56" />
        <circle cx="154" cy="314" r="64" />
        <circle cx="256" cy="316" r="54" />
        <circle cx="484" cy="316" r="58" />
        <circle cx="586" cy="308" r="64" />
        <circle cx="672" cy="314" r="52" />
      </g>
    </svg>
  );
}

function UpcomingWorkshopArt() {
  return (
    <svg
      className="hub-cover-svg"
      viewBox="0 0 420 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="420" height="240" fill="#E8F6DC" />
      <circle cx="72" cy="54" r="22" fill="#B8EC4A" opacity="0.52" />
      <circle cx="352" cy="60" r="28" fill="#3CCBE0" opacity="0.3" />
      <circle cx="328" cy="166" r="14" fill="#F7C331" opacity="0.75" />

      <rect
        x="48"
        y="120"
        width="44"
        height="44"
        rx="12"
        transform="rotate(-12 70 142)"
        fill="#F7C331"
      />
      <rect
        x="324"
        y="108"
        width="42"
        height="42"
        rx="12"
        transform="rotate(14 345 129)"
        fill="#FF6B35"
      />

      <path
        d="M-20 198 Q210 132 440 198 L440 260 L-20 260 Z"
        fill="#A8DC3B"
      />

      <g transform="translate(210, 140)">
        <circle cx="-40" cy="-40" r="21" fill="#9C6234" />
        <circle cx="40" cy="-40" r="21" fill="#9C6234" />
        <circle cx="-40" cy="-40" r="10.5" fill="#D59A6A" />
        <circle cx="40" cy="-40" r="10.5" fill="#D59A6A" />
        <circle cx="0" cy="0" r="52" fill="#A66A3A" />
        <ellipse cx="0" cy="12" rx="26" ry="20" fill="#F3C892" />
        <circle cx="-18" cy="-8" r="5.5" fill="#3A2313" />
        <circle cx="18" cy="-8" r="5.5" fill="#3A2313" />
        <circle cx="-32" cy="8" r="7.5" fill="#FF8DA1" opacity="0.62" />
        <circle cx="32" cy="8" r="7.5" fill="#FF8DA1" opacity="0.62" />
        <ellipse cx="0" cy="5" rx="7.5" ry="5" fill="#3A2313" />
        <path
          d="M-9 15 Q0 23 9 15"
          fill="none"
          stroke="#3A2313"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

function UpcomingBearAvatarSvg() {
  return (
    <svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#E8F6DC" />
      <circle cx="17" cy="20" r="9" fill="#9C6234" />
      <circle cx="47" cy="20" r="9" fill="#9C6234" />
      <circle cx="17" cy="20" r="4.5" fill="#D59A6A" />
      <circle cx="47" cy="20" r="4.5" fill="#D59A6A" />
      <circle cx="32" cy="36" r="21" fill="#A66A3A" />
      <ellipse cx="32" cy="41" rx="11" ry="8.5" fill="#F3C892" />
      <circle cx="24.5" cy="32.5" r="2.5" fill="#3A2313" />
      <circle cx="39.5" cy="32.5" r="2.5" fill="#3A2313" />
      <circle cx="19" cy="39" r="3.2" fill="#FF8DA1" opacity="0.65" />
      <circle cx="45" cy="39" r="3.2" fill="#FF8DA1" opacity="0.65" />
      <ellipse cx="32" cy="38" rx="3.4" ry="2.2" fill="#3A2313" />
      <path
        d="M28 42.5 Q32 46 36 42.5"
        fill="none"
        stroke="#3A2313"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function GameCoverArt({ coverId }: { coverId: string }) {
  switch (coverId) {
    case 'decibel-zoo':
      return <DecibelZooCoverArt />;
    case 'angry-lizi':
      return <AngryLiziCoverArt />;
    case 'gesture-christmas-tree':
      return <GestureChristmasTreeCoverArt />;
    case 'galaxy-particles':
      return <GalaxyParticlesCoverArt />;
    case 'midnight-billiards':
      return <MidnightBilliardsCoverArt />;
    case 'skywhale':
      return <SkywhaleCoverArt />;
    default:
      return <UpcomingWorkshopArt />;
  }
}

export function GameHubApp() {
  const [selectedCategory, setSelectedCategory] =
    useState<MiniGameCategoryId>('all');
  const [aboutOpen, setAboutOpen] = useState(false);

  const allGames = useMemo<PlayableMiniGameManifest[]>(
    () => getPlayableMiniGames(),
    [],
  );

  const filteredGames = useMemo(
    () => filterMiniGamesByCategory(allGames, selectedCategory),
    [allGames, selectedCategory],
  );

  const openGame = (appId: CockpitAppId) => {
    useCockpitStore.getState().setActiveAppId(appId);
  };

  return (
    <div className="game-hub-viewport">
      <div className="game-hub-root" aria-label="小游戏游乐场首页">
        <div className="hub-inner">
          {/* Top Arcade Header */}
          <header className="hub-header">
            <div className="hub-greeting">
              <div className="hub-avatar-ring">
                <GiraffeAvatarSvg />
              </div>
              <div className="hub-greeting-text">
                <div className="hub-title-row">
                  <h1 className="hub-hello">小游戏游乐场</h1>
                  <span className="hub-count-badge">
                    已收录 {allGames.length} 款
                  </span>
                </div>
                <p className="hub-tagline">
                  轻松解压的互动小游戏合集，随时开玩
                </p>
              </div>
            </div>

            <button
              type="button"
              className="toon-btn toon-btn-white hub-about-btn"
              onClick={() => setAboutOpen(true)}
            >
              <AboutMeIconSvg />
              <span>关于我</span>
            </button>
          </header>

          {/* Category Filter Shelf Bar */}
          <nav
            className="hub-toolbar"
            role="tablist"
            aria-label="小游戏分类筛选"
          >
            {MINI_GAME_CATEGORIES.map((category) => {
              const count = filterMiniGamesByCategory(
                allGames,
                category.id,
              ).length;
              const isActive = selectedCategory === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`hub-filter-pill ${isActive ? 'active' : ''}`}
                  onClick={() => setSelectedCategory(category.id)}
                >
                  <span>{category.label}</span>
                  <span className="hub-filter-count">{count}</span>
                </button>
              );
            })}
          </nav>

          {/* Unified Data-Driven Mini-Game Collection Shelf */}
          <section
            className={`hub-collection-grid ${
              filteredGames.length === 1 ? 'is-single-game' : ''
            }`}
            aria-label="小游戏合集列表"
          >
            {filteredGames.map((game) => {
              const meta = game.collectionMeta;
              const isNewTabExternal = meta.external?.launchMode === 'new-tab';

              return (
                <article
                  key={game.id}
                  className="hub-game-card"
                  data-game-id={game.id}
                >
                  {isNewTabExternal && meta.external ? (
                    <a
                      href={meta.external.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`hub-game-cover hub-cover-link hub-cover-tone-${meta.accentTone}`}
                      aria-label={`在新窗口打开 ${game.title}`}
                    >
                      <GameCoverArt coverId={meta.coverId} />
                      <div className="hub-cover-badges">
                        <span className="hub-cover-chip">
                          {meta.controlLabel}
                        </span>
                        <span className="hub-cover-chip hub-cover-chip-warm">
                          {meta.playersLabel}
                        </span>
                      </div>
                    </a>
                  ) : (
                    <div
                      className={`hub-game-cover hub-cover-tone-${meta.accentTone}`}
                      onClick={() => openGame(game.id)}
                      role="presentation"
                    >
                      <GameCoverArt coverId={meta.coverId} />
                      <div className="hub-cover-badges">
                        <span className="hub-cover-chip">
                          {meta.controlLabel}
                        </span>
                        <span className="hub-cover-chip hub-cover-chip-warm">
                          {meta.playersLabel}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="hub-game-body">
                    <div className="hub-game-copy">
                      <h2 className="hub-game-title">{game.title}</h2>
                      <p className="hub-game-tagline">{meta.tagline}</p>
                      <p className="hub-game-summary">{meta.summary}</p>
                    </div>

                    <ul className="hub-tag-list" aria-label="玩法亮点">
                      {meta.highlights.map((tag) => (
                        <li key={tag} className="hub-tag-item">
                          {tag}
                        </li>
                      ))}
                    </ul>

                    {isNewTabExternal && meta.external ? (
                      <a
                        href={meta.external.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="toon-btn toon-btn-orange hub-play-btn"
                      >
                        {meta.ctaLabel}
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="toon-btn toon-btn-orange hub-play-btn"
                        onClick={() => openGame(game.id)}
                      >
                        {meta.ctaLabel}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}

            {/* Full-Width Companion Strip linking to Creator Profile */}
            <article className="hub-upcoming-strip" aria-label="更多小游戏筹备中">
              <div className="hub-upcoming-strip-left">
                <div className="hub-upcoming-strip-avatar">
                  <UpcomingBearAvatarSvg />
                </div>
                <div className="hub-upcoming-strip-copy">
                  <div className="hub-upcoming-strip-head">
                    <span className="hub-upcoming-label">持续上新</span>
                    <h2 className="hub-upcoming-strip-title">
                      更多小游戏筹备中
                    </h2>
                  </div>
                  <p className="hub-upcoming-strip-desc">
                    欢迎关注我的小红书与微博，第一时间看新游预告，或私信告诉我你想玩的点子。
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="toon-btn toon-btn-cream hub-upcoming-strip-btn"
                onClick={() => setAboutOpen(true)}
              >
                关注动态 · 关于我
              </button>
            </article>
          </section>
        </div>

        <AboutCreatorModal
          open={aboutOpen}
          onClose={() => setAboutOpen(false)}
        />
      </div>
    </div>
  );
}
