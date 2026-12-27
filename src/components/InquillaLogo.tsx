import React from "react";

interface InquillaLogoProps {
  variant?: "dark" | "light";
  showWordmark?: boolean;
  size?: number;
  className?: string;
}

/**
 * Original Inquilla emblem combining a folded-corner document sheet
 * with a sweeping feather-quill silhouette and fine ink nib.
 */
export function InquillaLogo({
  variant = "dark",
  showWordmark = true,
  size = 30,
  className = "",
}: InquillaLogoProps) {
  const isLight = variant === "light";
  const pageFill = isLight ? "#FFFFFF" : "#6D42C7";
  const foldFill = isLight ? "#D7CBF5" : "#4E2A9B";
  const featherFill = isLight ? "#6D42C7" : "#FFFFFF";
  const stemStroke = isLight ? "#FFFFFF" : "#6D42C7";
  const wordmarkColor = isLight ? "text-white" : "text-[#15131B]";

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Document body with folded top-right corner */}
        <path
          d="M7 5.5C7 4.11929 8.11929 3 9.5 3H21.25L29 10.75V30.5C29 31.8807 27.8807 33 26.5 33H9.5C8.11929 33 7 31.8807 7 30.5V5.5Z"
          fill={pageFill}
        />
        {/* Crisp folded corner triangle */}
        <path
          d="M21.25 3V9C21.25 9.9665 22.0335 10.75 23 10.75H29L21.25 3Z"
          fill={foldFill}
        />
        {/* Subtle ruled text lines hinting at structured intelligence */}
        <path
          d="M11.5 11H16.8"
          stroke={isLight ? "#6D42C7" : "#FFFFFF"}
          strokeOpacity="0.45"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M11.5 14.5H15.1"
          stroke={isLight ? "#6D42C7" : "#FFFFFF"}
          strokeOpacity="0.32"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        {/* Sculptural feather vane sweeping across the sheet */}
        <path
          d="M11.4 27.6C12.1 22.5 15.6 16.5 23.6 13.1C23.1 17.8 20.6 22.4 16.4 25.1C15.1 25.9 13.4 26.8 11.4 27.6Z"
          fill={featherFill}
        />
        {/* Subtle notch detail in upper feather vane */}
        <path
          d="M19.8 17.4L22.9 16.5"
          stroke={stemStroke}
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        {/* Feather rachis & fine nib line extending diagonally */}
        <path
          d="M10.4 28.6L21.2 15.8"
          stroke={stemStroke}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>

      {showWordmark && (
        <span
          className={`font-display text-[1.25rem] font-semibold tracking-[-0.03em] leading-none ${wordmarkColor}`}
        >
          Inquilla
        </span>
      )}
    </span>
  );
}

