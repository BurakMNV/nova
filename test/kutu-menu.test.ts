import { describe, expect, it } from 'vitest';
// @ts-expect-error tarayıcı modülü
import { modelAilesi, oneCikanModeller } from '../public/kutu.js';

const modeller = [
  { id: 'claude-opus-5-6', ad: 'Opus 5.6', ajan: 'claude' },
  { id: 'claude-opus-5-5', ad: 'Opus 5.5', ajan: 'claude' },
  { id: 'gpt-6.3-astra', ad: 'GPT-6.3-Astra', ajan: 'gpt' },
  { id: 'gpt-6.2-astra', ad: 'GPT-6.2-Astra', ajan: 'gpt' },
  { id: 'neon-high', ad: 'Gemini Neon (High)', ajan: 'gemini' },
  { id: 'neon-low', ad: 'Gemini Neon (Low)', ajan: 'gemini' },
];

describe('model menüsünün kısa listesi', () => {
  it('sürümü ve eforu ayıklayıp aileyi bulur', () => {
    expect(modeller.map(({ ad }) => modelAilesi(ad)))
      .toEqual(['opus', 'opus', 'gpt astra', 'gpt astra', 'gemini neon', 'gemini neon']);
  });
  it('her ailenin ilkini gösterir', () => {
    expect(oneCikanModeller(modeller, 'claude-opus-5-6').map(({ id }: { id: string }) => id))
      .toEqual(['claude-opus-5-6', 'gpt-6.3-astra', 'neon-high']);
  });
  it('seçili eski modeli saklamaz', () => {
    expect(oneCikanModeller(modeller, 'neon-low').map(({ id }: { id: string }) => id)).toContain('neon-low');
  });
});
