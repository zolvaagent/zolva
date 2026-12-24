/** The outlines the dots of /2026 fill, in the browser: drawn on a hidden canvas, then sampled by gridPoints. */
import { gridPoints, type Points } from "./scenes.ts";

/** The Zolva mark (assets/brand/logo-v2/logo-zolva-small-s1.svg): x 189.6 to 810.7, y 279 to 723. */
export const MARK_PATH =
  "M801.376 371.373L718.376 288.373C712.374 282.371 704.235 279 695.748 279H308.258C299.771 279 291.632 282.371 285.63 288.373L201.13 372.873C188.634 385.369 188.634 405.631 201.13 418.127L259.376 476.373C271.872 488.869 271.872 509.131 259.376 521.627L199.13 581.873C186.634 594.369 186.634 614.631 199.13 627.127L285.63 713.627C291.632 719.629 299.771 723 308.258 723H694.748C703.235 723 711.374 719.629 717.376 713.627L801.376 629.627C813.872 617.131 813.872 596.869 801.376 584.373L740.13 523.127C727.634 510.631 727.634 490.369 740.13 477.873L801.376 416.627C813.872 404.131 813.872 383.869 801.376 371.373Z M306.317 311.686L254.074 363.929C247.774 370.229 252.236 381 261.145 381H402.376C416.63 381 423.769 398.234 413.689 408.314L230.97 591.033C224.472 597.531 224.77 608.154 231.623 614.277L301.724 676.921C308.053 682.577 317.697 682.306 323.699 676.304L665.689 334.314C675.769 324.234 668.63 307 654.376 307H317.63C313.387 307 309.317 308.686 306.317 311.686Z";

const SIZE = 400;

type Draw = (context: CanvasRenderingContext2D, fontFamily: string) => void;

const mark: Draw = (context) => {
  context.scale(SIZE / 640, SIZE / 640);
  context.translate(-181, -181);
  context.fill(new Path2D(MARK_PATH), "evenodd");
};

/** An open ring: the agent that watched and never traded. */
const ring: Draw = (context) => {
  context.lineWidth = SIZE * 0.13;
  context.lineCap = "round";
  context.beginPath();
  context.arc(SIZE / 2, SIZE / 2, SIZE * 0.4, -Math.PI * 0.42, Math.PI * 1.38);
  context.stroke();
};

const nextYear: Draw = (context, fontFamily) => {
  context.font = `700 ${SIZE / 2}px ${fontFamily}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("20", SIZE / 2, SIZE * 0.29);
  context.fillText("27", SIZE / 2, SIZE * 0.74);
};

function sample(draw: Draw, count: number, fontFamily: string): Points {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No 2D canvas");
  draw(context, fontFamily);
  const pixels = context.getImageData(0, 0, SIZE, SIZE).data;
  return gridPoints((x, y) => pixels[(Math.floor(y) * SIZE + Math.floor(x)) * 4 + 3] > 128, SIZE, count);
}

export type Figures = { mark: Points; ring: Points; nextYear: Points };

export function sampleFigures(count: number, fontFamily: string): Figures {
  return { mark: sample(mark, count, fontFamily), ring: sample(ring, count, fontFamily), nextYear: sample(nextYear, count, fontFamily) };
}
