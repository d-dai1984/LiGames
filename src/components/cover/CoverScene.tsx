import { memo } from 'react';
import type { AnimalId } from '../../apps/decibel-zoo/types';
import { Jumper, ZooGroup } from './CoverAnimals';
import { CoverLettering } from './CoverLettering';

function Leaves() {
  return (
    <svg viewBox="0 0 440 210" className="cover-leaves">
      <path d="M20 210Q-14 133 24 4Q113 54 108 165Q147 67 251 84Q249 166 137 210" fill="#487d0a"/>
      <path d="M0 210V71Q115 121 144 210Q195 115 307 142Q296 191 252 210" fill="#629c15"/>
      <path d="M0 146Q57 145 110 210H0M98 210Q61 126 112 85Q173 121 153 210M238 210Q291 159 352 175L325 210" fill="#3e6b08"/>
      <path d="M117 132L131 203M42 171L89 205M166 203L218 165" stroke="#78af1d" strokeWidth="9" strokeLinecap="round"/>
      <g transform="translate(199 169)">
        {[0,72,144,216,288].map(angle=><ellipse key={angle} transform={`rotate(${angle})`} cy="-19" rx="15" ry="21" fill="#fff9ea"/>)}
        <circle r="14" fill="#ffba21"/>
      </g>
    </svg>
  );
}

function Meadow() {
  return (
    <>
      <svg className="cover-hills" viewBox="0 0 1440 810" preserveAspectRatio="none">
        <path d="M0 435Q391 356 805 454T1440 411V810H0" fill="#a8dc3b"/>
        <path d="M0 515Q303 550 712 475T1440 506V810H0" fill="#88c417"/>
        <path d="M0 662Q292 571 725 599T1440 577V810H0" fill="#73b512"/>
        <path d="M64 760h12m298-75h6m-80 54h21m766 28h14m-42-41h5m134-56h21" stroke="#b5df40" strokeWidth="13" strokeLinecap="round"/>
      </svg>
      <div className="cover-clouds">
        {['near','far','west','east'].map(side=>(
          <svg className={side} key={side} viewBox="0 0 180 64">
            <path fill="white" d="M0 64Q0 26 35 27C47-9 106-10 119 25Q150 9 162 39Q181 43 180 64Z"/>
          </svg>
        ))}
      </div>
    </>
  );
}

function Decorations({isZoo}: {isZoo:boolean}) {
  return (
    <svg className="cover-decor" viewBox="0 0 1440 810">
      {[[399,117,.88],[1071,222,.8],[481,526,.75],[961,515,.8],[67,355,.68],[1388,413,.71]].map(([x,y,s])=>(
        <path key={x} transform={`translate(${x} ${y}) scale(${s})`} fill="#ffdc23" stroke="white" strokeWidth="4" strokeLinejoin="round"
          d="M0-26Q4-5 21 0Q4 3 0 26Q-4 3-21 0Q-4-5 0-26"/>
      ))}
      <path d="M337 273l-11-16m689-188l13-13M96 429l13-12M1160 534l-7-14" stroke="#ff697d" strokeWidth="12" strokeLinecap="round"/>
      <g fill="white"><circle cx="367" cy="398" r="7"/><circle cx="1342" cy="203" r="10"/><circle cx="524" cy="94" r="8"/></g>
      {!isZoo && <g fill="#234590">
        <path transform="translate(276 172) rotate(17)" d="M0 0v-62l55-10v55a16 13 0 1 1-10-10v-27l-35 7v46a16 13 0 1 1-10-11Z"/>
        <path transform="translate(1156 153) rotate(-14)" d="M0 0v-60q7 0 28 17v13L10-41V0A16 13 0 1 1 0-12Z"/>
      </g>}
    </svg>
  );
}

export const CoverScene = memo(function CoverScene({ isZoo, animal = 'marmot' }: {
  isZoo: boolean;
  animal?: AnimalId;
}) {
  return (
    <div className="cover-scene" aria-hidden="true">
      <Meadow />
      <div className="cover-stage">
        <Decorations isZoo={isZoo}/>
        {isZoo ? <><ZooGroup left/><ZooGroup left={false}/></> : (
          <>
            <Jumper left kind={animal} />
            <Jumper left={false} kind={animal === 'rabbit' ? 'marmot' : 'rabbit'} />
          </>
        )}
        <CoverLettering isZoo={isZoo} />
      </div>
      <Leaves/><Leaves/>
    </div>
  );
});
