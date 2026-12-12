import React from 'react';
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { C, FONT } from '../theme';

/**
 * 브랜드 심볼 — 흰색·에메랄드 육각 자물쇠 프리즘과 열쇠구멍.
 * `app/assets/brand/vaultguard-mark.svg`와 같은 경로를 쓴다(둘 다 고칠 것).
 */
const D = {
  arch: 'M62 115L62 82A82 82 0 0 1 226 82L226 116L189.9 96A48 48 0 1 0 97.8 95.1Z',
  whiteBand:
    'M134 92L137 92L137 134L37 191L37 301L100 336L101 316L136 334L137 399L0 323L0 168Z',
  greenBand: 'M151 92L289 169L289 322L153 399L151 399L151 357L251 301L251 190L151 135Z',
  whiteArm: 'M101 178L118 184L142 197L99 222L99 274L85 291L76 297L71 297L63 292L62 201Z',
  greenHook:
    'M189 179L192 180L226 200L226 291L145 338L142 338L105 318L103 314L139 295L145 296L189 271Z',
  greenCap: 'M144 153L179 171L184 174L185 177L146 196L136 194L105 179L104 176Z',
  keyhole: 'M132 233A13 13 0 1 1 158 233A13 13 0 1 1 132 233ZM137 245H153L156 270H134Z',
};

export function VaultGuardMark({
  size = 26,
  color = C.white,
  accent = C.green,
}: {
  /** 심볼 높이(px). 폭은 비율(290:400)로 따라간다. */
  size?: number;
  color?: string;
  accent?: string;
}) {
  return (
    <Svg width={(size * 290) / 400} height={size} viewBox="0 0 290 400">
      <Path d={D.arch} fill={color} />
      <Path d={D.whiteBand} fill={color} />
      <Path d={D.greenBand} fill={accent} />
      <Path d={D.whiteArm} fill={color} />
      <Path d={D.greenHook} fill={accent} />
      <Path d={D.greenCap} fill={accent} />
      <Path d={D.keyhole} fill={color} />
    </Svg>
  );
}

/** 워드마크 — 테크 산세리프(Oxanium) 대문자, 살짝 벌린 자간. */
export function Wordmark({
  fontSize = 15,
  color = C.text,
  style,
}: {
  fontSize?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text
      accessibilityRole="header"
      style={[
        {
          fontFamily: FONT.tech,
          fontSize,
          lineHeight: Math.round(fontSize * 1.18),
          letterSpacing: fontSize * 0.12,
          color,
          includeFontPadding: false,
        },
        style,
      ]}
    >
      VAULTGUARD
    </Text>
  );
}

/** 헤더용 조합(심볼 + 워드마크). */
export function BrandLockup({
  size = 26,
  style,
}: {
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, style]}>
      <VaultGuardMark size={size} />
      <Wordmark fontSize={size * 0.58} />
    </View>
  );
}
