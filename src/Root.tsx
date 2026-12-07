import type React from "react";
import { Composition } from "remotion";
import { calculateShortMetadata, SatisfyingShort, type SatisfyingShortProps } from "./compositions/SatisfyingShort.tsx";

const shortDefaults: SatisfyingShortProps = {
  resultUrl: "",
  showSafeArea: false,
  result: null,
};

export const Root: React.FC = () => (
  <Composition
    id="SatisfyingShort"
    component={SatisfyingShort}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={90}
    defaultProps={shortDefaults}
    calculateMetadata={calculateShortMetadata}
  />
);
