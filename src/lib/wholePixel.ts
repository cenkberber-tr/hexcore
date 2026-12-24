/** The nearest place on a whole screen pixel at the window's size: menus stand there, so nothing settles after their fade. */
export const wholePixel = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio;
