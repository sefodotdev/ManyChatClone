"use client";
import {
  House,
  Lightning,
  ChartBar,
  PlugsConnected,
  GearSix,
  Question,
  CaretDown,
  CaretRight,
  ArrowRight,
  ArrowLeft,
  Plus,
  InstagramLogo,
  FacebookLogo,
  ChatCircleText,
  PaperPlaneTilt,
  DotsThree,
  MagnifyingGlass,
  X,
  Check,
  CheckCircle,
  Play,
  Pause,
  Trash,
  Copy,
  ArrowUpRight,
  Globe,
  Link as LinkIcon,
  ShieldCheck,
  Info,
  Warning,
  Sparkle,
  Clock,
  SignOut,
  List,
  SquaresFour,
  PencilSimple,
  ArrowClockwise,
  ArrowUUpLeft,
  ArrowUUpRight,
  EnvelopeSimple,
  Users,
  Bell,
  CursorClick,
  Robot,
  Smiley,
  Image as ImageIcon,
} from "@phosphor-icons/react";
export const icons = {
  home: House,
  automation: Lightning,
  activity: ChartBar,
  channels: PlugsConnected,
  settings: GearSix,
  help: Question,
  down: CaretDown,
  right: CaretRight,
  arrow: ArrowRight,
  back: ArrowLeft,
  plus: Plus,
  instagram: InstagramLogo,
  facebook: FacebookLogo,
  comment: ChatCircleText,
  send: PaperPlaneTilt,
  more: DotsThree,
  search: MagnifyingGlass,
  close: X,
  check: Check,
  success: CheckCircle,
  play: Play,
  pause: Pause,
  trash: Trash,
  copy: Copy,
  external: ArrowUpRight,
  globe: Globe,
  link: LinkIcon,
  shield: ShieldCheck,
  info: Info,
  warning: Warning,
  sparkle: Sparkle,
  clock: Clock,
  logout: SignOut,
  list: List,
  grid: SquaresFour,
  edit: PencilSimple,
  refresh: ArrowClockwise,
  undo: ArrowUUpLeft,
  redo: ArrowUUpRight,
  email: EnvelopeSimple,
  users: Users,
  bell: Bell,
  click: CursorClick,
  robot: Robot,
  smiley: Smiley,
  image: ImageIcon,
};
export type IconName = keyof typeof icons;
export function Icon({
  name,
  size = 20,
  weight = "regular",
  className = "",
}: {
  name: IconName;
  size?: number;
  weight?: "regular" | "bold" | "fill";
  className?: string;
}) {
  const Component = icons[name];
  return (
    <Component
      size={size}
      weight={weight}
      className={className}
      aria-hidden="true"
    />
  );
}
