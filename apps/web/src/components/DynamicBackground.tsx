import { useTheme } from "../contexts/ThemeContext";

export function DynamicBackground() {
  const { theme } = useTheme();

  return (
    <div
      className={`dynamic-bg ${theme === "dark" ? "dynamic-bg--dark" : "dynamic-bg--light"}`}
      aria-hidden="true"
    >
      <div className="dynamic-bg-orb dynamic-bg-orb--1" />
      <div className="dynamic-bg-orb dynamic-bg-orb--2" />
      <div className="dynamic-bg-orb dynamic-bg-orb--3" />
    </div>
  );
}
