import { ANIMAL_PALETTES } from '../../apps/decibel-zoo/animalPalettes';
import type { AnimalId } from '../../apps/decibel-zoo/types';

const ink = '#3a2116';
const sides = [-1, 1];

interface AnimalProps {
  kind: AnimalId;
  pose?: 'laugh' | 'sing' | 'jump' | 'wink';
  tilt?: number;
}

// The origin is the middle of the face, so each head can turn independently.
function Animal({ kind, pose = 'laugh', tilt = 0 }: AnimalProps) {
  const { body, belly, earInner, accent, cheek, buckTeeth } = ANIMAL_PALETTES[kind];
  const giraffe = kind === 'giraffe';
  const elephant = kind === 'elephant';
  const jumping = pose === 'jump';
  const singing = pose === 'sing';
  return (
    <g fill={body}>
      {giraffe && !jumping ? (
        <g>
          <path d="M-54 48Q-88 160 -71 283Q-20 327 31 279Q17 180 46 44Z" />
          <path fill={accent} d="M-8 92q22 2 17 21t-36 9t19-30M-65 152q34-12 35 12t-40 23ZM26 201q-39-12-36 15t33 17Z"/>
        </g>
      ) : (
        <>
          <g stroke={body} strokeLinecap="round" strokeWidth="42">
            <path d={jumping ? 'M-40 141L-72 173M39 140L76 129' : 'M-40 137V170M40 137V170'}/>
            <path d={jumping ? 'M-45 94L-119 57M46 100L116 24' : 'M-42 90L-100 56M42 90L106 62'}/>
          </g>
          <rect x="-81" y="36" width="162" height="129" rx="63" />
          <ellipse cx="0" cy="112" rx="48" ry="43" fill={belly} />
        </>
      )}
      <g transform={`rotate(${tilt})`}>
        {sides.map(dir => (
          <g key={dir} transform={`scale(${dir} 1)`}>
            {kind === 'rabbit' ? (
              <g transform="translate(39 -54) rotate(13)">
                <g className="cover-ear">
                  <rect x="-24" y="-119" width="48" height="135" rx="24" />
                  <rect x="-12" y="-104" width="24" height="105" rx="12" fill={earInner} />
                </g>
              </g>
            ) : giraffe ? (
              <g>
                <path d="M33-61L41-109" stroke={accent} strokeWidth="11" strokeLinecap="round"/>
                <circle cx="42" cy="-110" r="15" fill={accent}/>
                <path d="M65-50Q72-95 133-79Q126-24 74-29" />
                <path d="M80-49Q101-77 118-68Q110-44 82-43" fill="#ff915c"/>
              </g>
            ) : elephant ? (
              <g transform="rotate(14 100 -6)">
                <ellipse cx="100" cy="-6" rx="60" ry="77"/>
                <ellipse cx="108" cy="-6" rx="39" ry="54" fill={earInner}/>
              </g>
            ) : (
              <g transform={kind === 'monkey' ? 'translate(97 -11)' : 'translate(70 -61)'}>
                <circle r={kind === 'monkey' ? 41 : 32} />
                <circle r={kind === 'monkey' ? 28 : 20} fill={earInner}/>
              </g>
            )}
          </g>
        ))}
        <rect x="-99" y="-81" width="198" height="169" rx="78" />
        {kind === 'monkey' && (
          <path d="M0-34C-40-83-104-22-67 25Q-47 78 0 74Q47 78 67 25C104-22 40-83 0-34" fill={belly} />
        )}
        {kind === 'marmot' && <ellipse cy="-55" rx="44" ry="26" fill="#d39966" />}
        {giraffe && <path d="M-25-80q-2 21 20 19t20-20ZM-97-20q26 6 24-14t-8-21Q-94-41-97-20" fill={accent} />}
        {!elephant && <rect x="-62" y="4" width="124" height="77" rx="38" fill={belly} />}
        {sides.map(dir => (
          <g key={dir} transform={`translate(${dir * 46} -13)`}>
            {singing || (pose === 'wink' && dir === 1) ? (
              <path d="M-14 5Q-1-16 14 5" fill="none" stroke={ink} strokeWidth="7" strokeLinecap="round"/>
            ) : (
              <g className="cover-eye">
                <ellipse rx="14" ry="17" fill={ink}/>
                <circle cx="-5" cy="-6" r="5" fill="white"/>
                <circle cx="6" cy="5" r="2.5" fill="white"/>
              </g>
            )}
            <ellipse cx={dir * 21} cy="29" rx="12" ry="7.5" fill={cheek}/>
          </g>
        ))}
        {elephant ? (
          <g>
            <path d="M-32 22q-4 32-21 19q8 24 29 5M32 22q4 32 21 19q-8 24-29 5" fill="#fffff0"/>
            <path d="M0 21C-3 101 85 88 77 45" fill="none" stroke="#d4d7e4" strokeWidth="35" strokeLinecap="round"/>
            <ellipse cx="76" cy="44" rx="12" ry="7" fill={accent}/>
            <path d="M-7 34h15M-2 47l13-3" stroke={body} strokeWidth="4" strokeLinecap="round"/>
          </g>
        ) : (
          <>
            {giraffe ? <path d="M-16 21l-3-4M16 21l3-4" stroke={accent} strokeWidth="8" strokeLinecap="round"/> :
              <path d="M-13 11Q0 6 13 11Q14 18 0 23Q-14 18-13 11" fill={ink}/>}
            <g transform={singing ? 'translate(0 -4) scale(1.45 1.22)' : undefined}>
              <path d="M-24 31Q-24 27-18 29Q0 33 18 29Q24 27 24 31C20 75-20 75-24 31" fill={ink}/>
              {buckTeeth && <path d="M-10 30h9v10h-7q-2 0-2-3ZM1 30h9v7q0 3-2 3H1Z" fill="white"/>}
              <path d="M-15 54Q-4 40 15 54Q0 69-15 54" fill="#ff718b"/>
            </g>
          </>
        )}
      </g>
    </g>
  );
}

function ShoutMarks() {
  return (
    <g strokeLinecap="round" strokeWidth="11" stroke="#ffdb27">
      <path d="M0 0l-14-32M24-3l10-48M48 10l28-25"/>
    </g>
  );
}

export function ZooGroup({ left }: { left: boolean }) {
  return (
    <svg className={left ? 'cover-left' : 'cover-right'} viewBox={left ? "-20 0 440 640" : "0 0 440 640"} aria-hidden="true">
      {left ? (
        <>
          <ellipse cx="117" cy="550" rx="106" ry="20" fill="#639f11"/>
          <ellipse cx="95" cy="612" rx="81" ry="15" fill="#629c11"/>
          <ellipse cx="275" cy="573" rx="84" ry="13" fill="#629c11"/>
          <ellipse cx="120" cy="482" rx="85" ry="77" fill="#f7c331"/>
          <g transform="translate(157 184) scale(1.12)">
            <g className="cover-sway"><Animal kind="giraffe" tilt={-11}/></g>
          </g>
          <g transform="translate(278 404) rotate(7) scale(.87)">
            <Animal kind="rabbit" pose="wink" tilt={6} />
          </g>
          <g transform="translate(90 472) rotate(-6) scale(.72)">
            <Animal kind="monkey" pose="sing" />
          </g>
          <g transform="translate(296 69) rotate(27) scale(.77)"><ShoutMarks/></g>
        </>
      ) : (
        <>
          <ellipse cx="261" cy="509" rx="137" ry="18" fill="#629c11"/>
          <ellipse cx="205" cy="609" rx="113" ry="16" fill="#629c11"/>
          <g transform="translate(256 238) rotate(9) scale(1.35)">
            <g className="cover-sway"><Animal kind="marmot" pose="sing"/></g>
          </g>
          <g transform="translate(99 136) rotate(-44)"><ShoutMarks/></g>
          <g transform="translate(198 438) rotate(-5) scale(.9)">
            <Animal kind="elephant" />
          </g>
        </>
      )}
    </svg>
  );
}

export function Jumper({ left, kind }: { left: boolean; kind: AnimalId }) {
  return (
    <svg className={left ? 'cover-left' : 'cover-right'} viewBox="0 0 440 640" aria-hidden="true">
      <g transform={left ? 'translate(46 461)' : 'translate(121 441)'}>
        <ellipse cx="131" cy="122" rx="161" ry="21" fill="#649e17" />
        {left ? (
          <>
            <rect width="262" height="124" rx="15" fill="#cf4824"/>
            <rect width="262" height="104" rx="15" fill="#ff7143"/>
            <rect width="262" height="31" rx="15" fill="#ff966e"/>
            {[41,131,221].map(x=><rect key={x} x={x-24} y="-13" width="48" height="22" rx="10" fill="#ffb299"/>)}
          </>
        ) : (
          <>
            <rect width="262" height="124" rx="15" fill="#db9511"/>
            <rect width="262" height="104" rx="15" fill="#f7c12d"/>
            <rect width="262" height="24" rx="12" fill="#ffdd75"/>
            <g fill="#e7a415"><circle cx="64" cy="60" r="22"/><circle cx="141" cy="43" r="12"/><circle cx="205" cy="85" r="17"/></g>
          </>
        )}
      </g>
      {left ? (
        <g fill="none" strokeWidth="17" strokeLinecap="round">
          {['#ff5974','#ff942d','#ffdc32','#73d868','#407aff'].map((color,i) => (
            <path key={color} d={`M${-140+i*12} ${390+i*16} Q30 ${421+i*16} 161 ${317+i*16}`} stroke={color}/>
          ))}
        </g>
      ) : (
        <path d="M37 435Q123 120 354 254" stroke="white" strokeWidth="9" strokeLinecap="round" strokeDasharray="12 23" fill="none"/>
      )}
      <g transform={left ? 'translate(195 221) rotate(-11) scale(1.04)' : 'translate(261 264) rotate(13) scale(.87)'}>
        <g className="cover-jumper"><Animal kind={kind} pose="jump" tilt={left ? -6 : 4} /></g>
      </g>
    </svg>
  );
}
