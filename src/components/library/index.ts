/**
 * Built-in component library (closed — part of the product). Each entry is a ComponentModule: typed params,
 * a design size/duration with protected in/out, and `build(params)` returning layers (SDK builders are handy).
 * Every entry is expanded and validated with its defaults and with edge params in tests/unit/components.test.ts.
 */
import type { ComponentModule } from '../runtime';
import { lowerThird } from './lowerThird';
import { statCounter } from './statCounter';
import { ctaButton, demoCursor, loader, progressBar, toggleSwitch } from './interaction';
import { iosNotification, toast } from './notifications';
import { priceTag, stickerBadge } from './badges';
import { beforeAfter, logoSting, phoneFrame, phoneHand } from './media';
import { reviewCard } from './social';
import { captions, countdown, ticker } from './captions';
import { comparison, timeline } from './layouts';

export const BUILTIN_COMPONENTS: Record<string, ComponentModule> = {
  'lower-third': lowerThird,
  'stat-counter': statCounter,
  'cta-button': ctaButton,
  'toggle-switch': toggleSwitch,
  loader,
  'progress-bar': progressBar,
  'demo-cursor': demoCursor,
  toast,
  'ios-notification': iosNotification,
  'sticker-badge': stickerBadge,
  'price-tag': priceTag,
  'phone-frame': phoneFrame,
  'phone-hand': phoneHand,
  'before-after': beforeAfter,
  'logo-sting': logoSting,
  'review-card': reviewCard,
  captions,
  ticker,
  countdown,
  comparison,
  timeline,
};
