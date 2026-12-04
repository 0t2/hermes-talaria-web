// The dashboard's own React, so the plugin renders inside the host's tree.
import { sdk } from "./sdk";

const React = sdk.React;
export default React;
export const { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } = React;
