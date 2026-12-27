import Svg, { Circle, Path, Rect } from "react-native-svg";

const BODY = "#c83d3e";
const SHADE = "#9c2a2c";
const WINDOW = "#dbe5f9";
const WHEEL = "#0b1224";
const HUB = "#cad2e6";
const ROAD = "#4e5f9c";

// Decoration on the home screen, so screen readers skip it.
export function CarIllustration() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 1510 532" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx={755} cy={530} r={530} fill="#222e52" />
      <Circle cx={755} cy={532} r={388} fill="#2f3c6b" />
      <Rect x={0} y={476} width={1510} height={8} fill={ROAD} />
      <Rect x={74} y={502} width={124} height={9} rx={4} fill={ROAD} />
      <Rect x={1300} y={502} width={144} height={9} rx={4} fill={ROAD} />
      <Path
        d="M424 412V350Q428 318 466 308L574 287L668 198Q686 180 712 180H880Q908 180 930 198L1010 285L1076 300Q1106 310 1108 346V412Z"
        fill={BODY}
      />
      <Path d="M624 286 698 216Q704 210 712 210H776V286Z" fill={WINDOW} />
      <Path d="M806 210H878Q890 210 898 218L961 286H806Z" fill={WINDOW} />
      <Rect x={788} y={294} width={8} height={116} fill={SHADE} />
      <Rect x={812} y={322} width={56} height={15} rx={7} fill="#fff" />
      <Path d="M423 347H464Q481 347 481 365T464 383H423Z" fill="#f9d98b" />
      <Rect x={1076} y={339} width={32} height={41} fill="#f6b4b0" />
      <Rect x={403} y={407} width={724} height={23} rx={11} fill={SHADE} />
      <Circle cx={564} cy={418} r={66} fill={WHEEL} />
      <Circle cx={564} cy={418} r={29} fill={HUB} />
      <Circle cx={961} cy={418} r={66} fill={WHEEL} />
      <Circle cx={961} cy={418} r={29} fill={HUB} />
    </Svg>
  );
}
