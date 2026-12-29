// A picture placed on the map. Herdr samples a stretched picture past its edge, into whatever lies beside it in
// its texture, which shows as a hairline around it. So every picture is drawn half a pixel of its own too large
// and cut back by its box. `px`: how many pixels wide the file is (an svg: its viewBox).
import { div, image } from "gpui-kit";

export const box = (el, x, y, w, h) => el.absolute().left(x).top(y).w(w).h(h);
// Pictures that lie edge to edge overlap by LAP: two edges on one pixel would let what is below shine through.
export const LAP = 0.75;
export function pic(file, x, y, w, h, px) {
  const e = px ? (w / px) * 0.6 : 0.8;
  return box(div(), x, y, w, h)
    .overflow_hidden()
    .child(box(image(file), -e, -e, w + 2 * e, h + 2 * e));
}
