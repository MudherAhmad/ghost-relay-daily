export const HANDOFF_SIGNALS = Object.freeze({
  echo: "Follow the Echo",
  steady: "Take the safe route",
  surge: "Try the Surge"
});

export const isHandoffSignal = value => typeof value === "string" && Object.hasOwn(HANDOFF_SIGNALS, value);
