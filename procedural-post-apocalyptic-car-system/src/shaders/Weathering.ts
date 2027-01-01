/**
 * fbm-driven weathering for body panels: rust patches, peeling paint with a
 * primer halo, vertical dirt/rust streaks, sun-bleach, dust, winter grime,
 * bare metal in dents and fire damage.
 */
export const WEATHERING_GLSL = /* glsl */ `
uniform float uRustLevel, uPaintFade, uDentIntensity, uBurn, uSeed;
uniform vec3 uRustLight, uRustMedium, uRustHeavy, uRustBurnt;
uniform vec3 uDirtSummer, uDirtWinter, uPrimer, uBareMetal;

void applyWeathering(
  vec3 p, vec3 wn, float edge, float dent,
  inout vec3 col, inout float rough, inout float metal, inout float clear
) {
  vec3 q = p + uSeed;
  float big = fbm(q * 1.9);
  float fine = fbm(q * 11.0);
  float low = 1.0 - smoothstep(0.3, 0.85, p.y);
  float nearEdge = 1.0 - smoothstep(0.0, 0.11, edge);
  float up = clamp(wn.y, 0.0, 1.0);

  // --- Sun bleach: chalky clear-coat failure, worst on horizontal panels ---
  float patchy = smoothstep(0.3, 0.72, fbm(q * 2.8 + 7.0));
  float bleach = uPaintFade * clamp(0.25 + up * 0.75, 0.0, 1.0) * (0.35 + 0.65 * patchy);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(luma) * 0.9 + vec3(0.17, 0.15, 0.13), bleach * 0.75);
  clear *= 1.0 - smoothstep(0.15, 0.6, bleach);
  rough = mix(rough, 0.72, bleach);
  metal *= 1.0 - bleach * 0.7;

  // --- Bare metal scrapes inside crash dents ---
  float scrape = smoothstep(0.015, 0.09, dent + (fine - 0.5) * 0.09);
  col = mix(col, uBareMetal * (0.55 + 0.5 * vnoise(q * 45.0)), scrape * step(0.47, fbm(q * 7.0)));
  rough = mix(rough, 0.5, scrape);

  // --- Rust field: sills, arches, panel edges and dents corrode first ---
  float field = big + low * 0.13 + nearEdge * 0.11 + min(dent, 0.2) * 0.8 * uDentIntensity
              + (fine - 0.5) * 0.3 + (vnoise(q * 55.0) - 0.5) * 0.07;
  float thr = mix(1.08, 0.43, uRustLevel);
  float halo = smoothstep(thr - 0.17, thr, field);
  float primer = smoothstep(thr - 0.055, thr - 0.035, field);
  float rust = smoothstep(thr, thr + 0.025, field);

  // Orange tide-marks bleeding out of rust
  col = mix(col, uRustLight, halo * 0.45 * smoothstep(0.35, 0.65, fine));
  // Peeled paint exposes primer
  col = mix(col, uPrimer * (0.8 + 0.4 * fine), primer);
  vec3 rustCol = mix(uRustLight, uRustMedium, smoothstep(0.3, 0.55, fine));
  rustCol = mix(rustCol, uRustHeavy, smoothstep(0.42, 0.7, fbm(q * 5.0 + 3.0)));
  rustCol *= 0.75 + 0.5 * vnoise(q * 90.0);
  col = mix(col, rustCol, rust);
  rough = mix(rough, 0.9, max(primer * 0.8, rust));
  metal = mix(metal, 0.12, max(primer, rust));
  clear *= 1.0 - max(primer, rust);

  // --- Vertical streaks on side faces ---
  float side = 1.0 - abs(wn.y);
  float streak = smoothstep(0.56, 0.8, vnoise(vec3(q.x * 22.0, q.y * 1.3, q.z * 22.0)))
               * smoothstep(0.35, 0.7, fbm(q * 2.0 + 21.0)) * side;
  col = mix(col, uRustMedium * 0.85, streak * uRustLevel * 0.65);

  // --- Dust (summer) and road grime (winter) ---
  float summer = 1.0 - uSeason;
  float dust = clamp(low * 0.75 + up * 0.35 + (big - 0.5) * 0.9, 0.0, 1.0);
  col = mix(col, uDirtSummer * (0.85 + 0.3 * fine), dust * summer * 0.55);
  float grime = (1.0 - smoothstep(0.35, 0.95, p.y + (fine - 0.5) * 0.35)) * uSeason;
  col = mix(col, uDirtWinter, grime * 0.6);
  float dirtAmt = max(dust * summer, grime);
  rough = mix(rough, 0.88, dirtAmt * 0.75);
  clear *= 1.0 - dirtAmt * 0.6;

  // --- Fire damage ---
  if (uBurn > 0.001) {
    float char_ = smoothstep(0.25, 0.55, fbm(q * 1.4 + 31.0) + up * 0.15) * uBurn;
    vec3 ash = mix(uRustBurnt, vec3(0.018), smoothstep(0.35, 0.65, fine));
    ash = mix(ash, vec3(0.33, 0.31, 0.29), smoothstep(0.66, 0.8, fbm(q * 4.0)));
    ash = mix(ash, uRustMedium * 0.9, smoothstep(0.58, 0.72, fbm(q * 2.7 + 5.0)));
    col = mix(col, ash, char_);
    rough = mix(rough, 0.95, char_);
    metal = mix(metal, 0.2, char_);
    clear *= 1.0 - char_;
  }
}
`;
