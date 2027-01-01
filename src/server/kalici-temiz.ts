// Kurallar tarayıcıyla ortaktır: gönderilmemiş taslaklar da aynı süzgeçten geçer.
// @ts-expect-error Tarayıcı modülündeki saf işlev; türü burada verilir.
import { kaliciHassasTemizle as temizle } from '../../public/kalici-temiz.js';

export const kaliciHassasTemizle: (metin: string) => string = temizle;
