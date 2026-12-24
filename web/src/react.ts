// One place the app takes React from.
import * as react from "react";

const React = ((react as { default?: unknown }).default ?? react) as typeof import("react");
export default React;
export const { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, useId } = React;
