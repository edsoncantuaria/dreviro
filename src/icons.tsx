import databaseZap from "lucide-static/icons/database-zap.svg?raw";
import tableProperties from "lucide-static/icons/table-properties.svg?raw";
import arrowRightLeft from "lucide-static/icons/arrow-right-left.svg?raw";
import upload from "lucide-static/icons/upload.svg?raw";
import download from "lucide-static/icons/download.svg?raw";
import fileText from "lucide-static/icons/file-text.svg?raw";
import creditCard from "lucide-static/icons/credit-card.svg?raw";
import userCog from "lucide-static/icons/user-cog.svg?raw";
import panelLeftClose from "lucide-static/icons/panel-left-close.svg?raw";
import panelLeftOpen from "lucide-static/icons/panel-left-open.svg?raw";
import panelRightClose from "lucide-static/icons/panel-right-close.svg?raw";
import panelRightOpen from "lucide-static/icons/panel-right-open.svg?raw";
import chevronDown from "lucide-static/icons/chevron-down.svg?raw";
import chevronUp from "lucide-static/icons/chevron-up.svg?raw";
import chevronLeft from "lucide-static/icons/chevron-left.svg?raw";
import chevronRight from "lucide-static/icons/chevron-right.svg?raw";
import check from "lucide-static/icons/check.svg?raw";
import x from "lucide-static/icons/x.svg?raw";
import plus from "lucide-static/icons/plus.svg?raw";
import minus from "lucide-static/icons/minus.svg?raw";
import search from "lucide-static/icons/search.svg?raw";
import alertTriangle from "lucide-static/icons/alert-triangle.svg?raw";
import checkCircle2 from "lucide-static/icons/check-circle-2.svg?raw";
import xCircle from "lucide-static/icons/x-circle.svg?raw";
import info from "lucide-static/icons/info.svg?raw";
import calendar from "lucide-static/icons/calendar.svg?raw";
import moreHorizontal from "lucide-static/icons/more-horizontal.svg?raw";
import refreshCw from "lucide-static/icons/refresh-cw.svg?raw";
import trash2 from "lucide-static/icons/trash-2.svg?raw";
import play from "lucide-static/icons/play.svg?raw";
import rotateCcw from "lucide-static/icons/rotate-ccw.svg?raw";
import shieldCheck from "lucide-static/icons/shield-check.svg?raw";
import eye from "lucide-static/icons/eye.svg?raw";
import eyeOff from "lucide-static/icons/eye-off.svg?raw";
import logOut from "lucide-static/icons/log-out.svg?raw";
import receipt from "lucide-static/icons/receipt.svg?raw";
import pencil from "lucide-static/icons/pencil.svg?raw";
import undo2 from "lucide-static/icons/undo-2.svg?raw";
import ban from "lucide-static/icons/ban.svg?raw";
import fileUp from "lucide-static/icons/file-up.svg?raw";

const ICONS = {
  "database-zap": databaseZap,
  "table-properties": tableProperties,
  "arrow-right-left": arrowRightLeft,
  upload,
  download,
  "file-text": fileText,
  "credit-card": creditCard,
  "user-cog": userCog,
  "panel-left-close": panelLeftClose,
  "panel-left-open": panelLeftOpen,
  "panel-right-close": panelRightClose,
  "panel-right-open": panelRightOpen,
  "chevron-down": chevronDown,
  "chevron-up": chevronUp,
  "chevron-left": chevronLeft,
  "chevron-right": chevronRight,
  check,
  x,
  plus,
  minus,
  search,
  "alert-triangle": alertTriangle,
  "check-circle-2": checkCircle2,
  "x-circle": xCircle,
  info,
  calendar,
  "more-horizontal": moreHorizontal,
  "refresh-cw": refreshCw,
  "trash-2": trash2,
  play,
  "rotate-ccw": rotateCcw,
  "shield-check": shieldCheck,
  eye,
  "eye-off": eyeOff,
  "log-out": logOut,
  receipt,
  pencil,
  "undo-2": undo2,
  ban,
  "file-up": fileUp,
} as const;

export type IconName = keyof typeof ICONS;

function cleanSvg(raw: string, size: number): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/width="24"/, `width="${size}"`)
    .replace(/height="24"/, `height="${size}"`)
    .replace(/stroke-width="2"/, 'stroke-width="1.8"');
}

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <span
      className={className ? `ico ${className}` : "ico"}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: cleanSvg(ICONS[name], size) }}
    />
  );
}

export function BrandMark({ size = 28 }: { size?: number }) {
  const inner = Math.round(size * 0.62);
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <Icon name="database-zap" size={inner} />
    </span>
  );
}
