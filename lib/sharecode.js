'use strict';

// Kod vzhledu z aplikace Tomovnice: NICE1- + base64url(raw deflate(JSON)); starsi prefixy TOMO1- a FAZT1- se prijimaji a prevedou na NICE1- (obsah je stejny).

const zlib = require('zlib');

const MAX_JSON = 64 * 1024; // stejny strop jako ShareCode.kt v aplikaci
const TOKEN = /(?:NICE1|TOMO1|FAZT1)-([A-Za-z0-9_-]+)/;

// Udrzovat v souladu s STYLE_KEYS + SHARE_EXTRA_KEYS v settings.rs.
const STYLE_KEYS = [
  'theme', 'accent_color', 'custom_background', 'custom_key', 'custom_text',
  'key_height_dp', 'bar_height_dp', 'key_width_dp', 'key_radius_dp', 'key_text_percent', 'key_gap_dp', 'row_gap_dp', 'key_font', 'trail_width_dp', 'trail_length_percent',
  'tap_time_percent', 'trace_time_percent', 'done_time_percent',
  'key_label_x', 'key_label_y', 'word_x', 'word_y', 'key_hint_x', 'key_hint_y', 'key_hint_pos', 'label_locks', 'hint_locks',
  'key_popup', 'key_hints', 'key_shadow', 'animations', 'swipe_trail', 'swipe_glow', 'key_glow',
  'hint_color', 'hint_percent', 'tap_effect', 'tap_key_color', 'neon_color', 'glow_color', 'glow_style',
  'popup_color', 'alts_color', 'number_divider', 'trail_color', 'trail_style', 'text_color2',
  'digit_text_color', 'digit_key_color', 'key_color2', 'background_color2',
  'digit_key_color2', 'digit_text_color2',
  'bg_grad_dir', 'key_grad_dir', 'digit_key_grad_dir', 'text_grad_dir', 'digit_text_grad_dir', 'outline_grad_dir',
  'paint_color1', 'paint_color2', 'paint_color3', 'paint_color4', 'paint_color5', 'paint_color6',
  'passed_text_color', 'tap_text_color', 'hover_text_color', 'label_weight', 'digit_weight',
  'neon_color2', 'outline_color', 'outline_color2', 'digit_outline_color', 'digit_outline_color2', 'outline_tap_color', 'outline_hover_color',
  'outline_passed_color', 'trace_key_color', 'trace_key_color2', 'trace_outline_color', 'trace_outline_color2', 'trace_text_color', 'trace_text_color2', 'hover_text_color2', 'outline_hover_color2', 'passed_text_color2', 'outline_passed_color2', 'outline_width_dp', 'char_outline', 'char_outline_color', 'digit_char_outline', 'digit_char_outline_color', 'tap_hint_color', 'trace_hint_color', 'passed_hint_color', 'trail_lift', 'trail_extra', 'color2_rest', 'color2_tap', 'color2_swipe', 'color2_done',
  'color2_rest_key', 'color2_rest_text', 'color2_rest_outline',
  'color2_tap_key', 'color2_tap_text', 'color2_tap_outline',
  'color2_swipe_key', 'color2_swipe_text', 'color2_swipe_outline',
  'color2_done_key', 'color2_done_text', 'color2_done_outline',
  'tap_digit_char_outline_color', 'tap_char_outline_color', 'trace_char_outline_color', 'passed_char_outline_color', 'tap_key_grad_dir', 'tap_text_grad_dir', 'tap_outline_grad_dir', 'trace_key_grad_dir', 'trace_text_grad_dir', 'trace_outline_grad_dir', 'done_key_grad_dir', 'done_text_grad_dir', 'done_outline_grad_dir',
  'special_outline', 'paint_more', 'trail_color2', 'glow_color2', 'tap_text_color2', 'outline_tap_color2',
  'row_offsets', 'row_locks', 'macro_key',
  'language', 'layout', 'show_number_row'
];

const COLOR = /^(#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?|rainbow)?$/;

function isColorKey(key) {
  return /color[0-9]?$/.test(key) || key === 'custom_background' || key === 'custom_key' || key === 'custom_text';
}

function isLocks(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length <= 64 && keys.every(function (k) {
    const v = value[k];
    return /^[0-9]{1,10}$/.test(k) && Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
  });
}

// Propusti jen zname klice s hodnotou rozumneho tvaru; rozsahy cisel orezava az vykreslovani.
function sanitizeStyle(obj) {
  const out = {};
  for (const key of STYLE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    const value = obj[key];
    if (key === 'label_locks' || key === 'hint_locks') {
      if (isLocks(value)) out[key] = value;
    } else if (key === 'row_offsets' || key === 'row_locks') {
      if (Array.isArray(value) && value.length <= 8 && value.every(function (v) {
        return typeof v === 'boolean' || Number.isFinite(v);
      })) out[key] = value;
    } else if (isColorKey(key)) {
      if (typeof value === 'string' && COLOR.test(value)) out[key] = value;
    } else if (typeof value === 'boolean' || Number.isFinite(value)) {
      out[key] = value;
    } else if (typeof value === 'string' && value.length <= 64 && !/[\\/<>"'\u0000-\u001f]|\.\./.test(value)) {
      out[key] = value;
    }
  }
  return out;
}

/** Vytahne kod z libovolneho textu (i z cele sdilene zpravy), vzdy v podobe NICE1-; null = zadny tam neni. */
function extractToken(text) {
  const m = TOKEN.exec(typeof text === 'string' ? text : '');
  return m ? 'NICE1-' + m[1] : null;
}

/** Ocisteny vzhled z kodu, nebo null kdyz kod neni platny. */
function decodeStyle(text) {
  const token = extractToken(text);
  if (!token) return null;
  try {
    const raw = Buffer.from(token.slice(6), 'base64url');
    const json = zlib.inflateRawSync(raw, { maxOutputLength: MAX_JSON }).toString('utf8');
    const obj = JSON.parse(json);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const style = sanitizeStyle(obj);
    return style.theme !== undefined && Object.keys(style).length >= 20 ? style : null;
  } catch (err) {
    return null;
  }
}

module.exports = { extractToken: extractToken, decodeStyle: decodeStyle, STYLE_KEYS: STYLE_KEYS };
