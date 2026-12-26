export interface FullscreenToggleIconProps {
  active: boolean;
  size?: number;
}

export function FullscreenToggleIcon({
  active,
  size = 16,
}: FullscreenToggleIconProps) {
  if (active) {
    return (
      <svg
        viewBox="0 0 20 20"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M7 3v4H3M13 3v4h4M3 13h4v4M17 13h-4v4" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" />
    </svg>
  );
}
