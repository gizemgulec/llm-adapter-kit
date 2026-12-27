import Svg, { Path, Rect } from "react-native-svg";
import { colors } from "../colors";

type Props = { size?: number; color?: string };

const stroke = { fill: "none", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function ShieldIcon({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 1.5 21 4.5V11c0 5.6-3.7 9.6-9 11.5C6.7 20.6 3 16.6 3 11V4.5Z" fill="#c83d3e" />
      <Path d="m8.3 11.8 2.6 2.6 4.9-5.1" stroke={colors.surface} {...stroke} strokeWidth={2.2} />
    </Svg>
  );
}

export function DocumentIcon({ size = 20, color = colors.link }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M14 2H5v20h14V7ZM14 2v5h5M9 12h6M9 16.5h6" stroke={color} {...stroke} />
    </Svg>
  );
}

export function BackIcon({ size = 24, color = colors.surface }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="m15 5-7 7 7 7" stroke={color} {...stroke} strokeWidth={2.4} />
    </Svg>
  );
}

export function ArrowIcon({ size = 18, color = colors.accent }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6 18 18 6M8 6h10v10" stroke={color} {...stroke} strokeWidth={2.8} />
    </Svg>
  );
}

export function ChevronIcon({ size = 18, color = colors.link, up }: Props & { up: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={up ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} stroke={color} {...stroke} />
    </Svg>
  );
}

export function CheckIcon({ size = 14, color = colors.surface }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="m5 12.5 4.5 4.5L19 7.5" stroke={color} {...stroke} strokeWidth={3.5} />
    </Svg>
  );
}

export function CrossIcon({ size = 14, color = colors.surface }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M5 5l14 14M19 5 5 19" stroke={color} {...stroke} strokeWidth={3.5} />
    </Svg>
  );
}

// "!" and, upside down, "i".
export function MarkIcon({ size = 16, color = colors.surface, info = false }: Props & { info?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={10.3} y={info ? 9.5 : 2.5} width={3.4} height={12} rx={1.7} fill={color} />
      <Rect x={10.1} y={info ? 3 : 17.5} width={3.8} height={3.8} rx={1.9} fill={color} />
    </Svg>
  );
}
