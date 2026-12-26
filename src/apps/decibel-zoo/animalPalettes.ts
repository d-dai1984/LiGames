import type { AnimalId } from './types';

interface AnimalPalette {
  body: string;
  belly: string;
  accent: string;
  earInner: string;
  cheek: string;
  buckTeeth: boolean;
}

export const ANIMAL_PALETTES: Record<AnimalId, AnimalPalette> = {
  marmot: {
    body: '#C68B59',
    belly: '#F7E3C6',
    accent: '#8F5930',
    earInner: '#F2C6B6',
    cheek: '#FF92A8',
    buckTeeth: true,
  },
  rabbit: {
    body: '#FFF8F4',
    belly: '#FFE4EC',
    accent: '#F0CFD6',
    earInner: '#FF9EB5',
    cheek: '#FF8AA8',
    buckTeeth: true,
  },
  giraffe: {
    body: '#F7C331',
    belly: '#FFF3C8',
    accent: '#8C5327',
    earInner: '#FFD966',
    cheek: '#FF8DA1',
    buckTeeth: false,
  },
  elephant: {
    body: '#B2B4C2',
    belly: '#DCE0EC',
    accent: '#8C90A4',
    earInner: '#E5889E',
    cheek: '#E5889E',
    buckTeeth: false,
  },
  monkey: {
    body: '#B9642A',
    belly: '#F8D7B0',
    accent: '#7A3E16',
    earInner: '#F6C694',
    cheek: '#FF8A80',
    buckTeeth: false,
  },
};
