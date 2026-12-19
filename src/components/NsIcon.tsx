import type { SVGProps } from 'react';

export type NsIconName =
  | 'calendar-days'
  | 'wallet'
  | 'target'
  | 'refresh-cw'
  | 'user-round'
  | 'plus'
  | 'download'
  | 'chevron-left'
  | 'chevron-right'
  | 'search'
  | 'sliders-horizontal'
  | 'external-link'
  | 'pencil'
  | 'trash-2'
  | 'chart-no-axes-combined'
  | 'arrow-down-left'
  | 'arrow-up-right'
  | 'piggy-bank'
  | 'shield-check'
  | 'receipt'
  | 'banknote'
  | 'house'
  | 'car-front'
  | 'utensils'
  | 'heart-pulse'
  | 'shopping-bag'
  | 'gift'
  | 'bolt'
  | 'coins'
  | 'book-open'
  | 'baby'
  | 'plane'
  | 'coffee'
  | 'circle-check'
  | 'clock'
  | 'calendar-check'
  | 'cloud'
  | 'chart-pie'
  | 'file-spreadsheet';

interface NsIconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: NsIconName;
}

const SPRITE_BASE = `${import.meta.env.BASE_URL}icons/sprite.svg`;

/**
 * Renders an icon from the custom Nhịp Sống SVG sprite pack (`public/icons/sprite.svg`).
 * Uses `currentColor` so Tailwind text color utilities style the icon seamlessly.
 */
export function NsIcon({ name, className = 'h-4 w-4', ...rest }: NsIconProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`inline-block shrink-0 ${className}`}
      {...rest}
    >
      <use href={`${SPRITE_BASE}#${name}`} />
    </svg>
  );
}

/**
 * Maps any family finance category (new 4-block standard or legacy aliases)
 * to the matching custom icon in the Nhịp Sống icon pack.
 */
export function getCategoryIconName(category: string): NsIconName {
  const lower = category.trim().toLowerCase();
  if (lower.includes('quỹ dự phòng')) return 'shield-check';
  if (lower.includes('stupid') || lower.includes('chi ngu')) return 'shopping-bag';
  if (lower.includes('trả góp xe') || lower.includes('xe & đi lại') || lower.includes('đi lại')) {
    return 'car-front';
  }
  if (lower.includes('trả nợ') || lower.includes('lãi vay')) return 'receipt';
  if (lower.includes('điện nước')) return 'bolt';
  if (lower.includes('nhà')) return 'house';
  if (lower.includes('ăn uống')) return 'utensils';
  if (lower.includes('con nhỏ') || lower.includes('bé')) return 'baby';
  if (lower.includes('y tế') || lower.includes('bảo hiểm') || lower.includes('sức khỏe')) {
    return 'heart-pulse';
  }
  if (lower.includes('học tập') || lower.includes('phát triển')) return 'book-open';
  if (lower.includes('hưởng thụ') || lower.includes('cà phê')) return 'coffee';
  if (lower.includes('du lịch')) return 'plane';
  if (lower.includes('gia đình') || lower.includes('hiếu hỉ') || lower.includes('quà')) {
    return 'gift';
  }
  if (lower.includes('lương')) return 'banknote';
  if (lower.includes('thưởng') || lower.includes('phụ cấp')) return 'gift';
  if (lower.includes('đầu tư') || lower.includes('tiết kiệm')) return 'piggy-bank';
  return 'coins';
}
