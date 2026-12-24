import posthog from "posthog-js";

posthog.init("phc_xro6ot7Wxs8Nrd7t4gL6yQKWK8n6LA4i8w4Q883jvHh8", {
  api_host: "https://eu.i.posthog.com",
  autocapture: true,
  capture_pageview: true,
  capture_pageleave: true,
  persistence: "localStorage",
  // Taps are counted without the text on what was tapped (a denomination, a name, a message)
  mask_all_text: true,
  mask_all_element_attributes: true,
  disable_session_recording: false,
  // Recordings show where people tap, never what is written or shown: all text is masked and
  // pictures (members' photos) are left out, so no faith, name or photo of anyone ends up in them
  session_recording: {
    maskAllInputs: true,
    maskTextSelector: "*",
    blockSelector: "img, video, [data-private]",
  },
});

export default posthog;

export function identify(userId, properties = {}) {
  posthog.identify(userId, properties);
}

export function track(event, properties = {}) {
  posthog.capture(event, properties);
}

export function reset() {
  posthog.reset();
}
