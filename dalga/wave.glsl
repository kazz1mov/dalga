// SPDX-License-Identifier: GPL-2.0-or-later

uniform vec4 dalgaMotion; // Flow time, playback drive, bass, treble.
uniform vec2 dalgaGeometry; // Aspect ratio and noise offset.
uniform vec3 dalgaCore;
uniform vec3 dalgaMist;
uniform vec3 dalgaEdge;
uniform float dalgaPulse;

float grainHash(vec2 p) {
    vec3 v = fract(vec3(p.xyx) * 0.1031);
    v += dot(v, v.yzx + 33.33);
    return fract((v.x + v.y) * v.z);
}

float softCurrent(vec2 p) {
    float broad = sin(dot(p, vec2(1.70, 1.16)) +
                      0.72 * sin(dot(p, vec2(-0.52, 1.43))));
    float lateral = cos(dot(p, vec2(-1.20, 2.12)) +
                        0.58 * sin(dot(p, vec2(1.04, 0.83))));
    float fine = sin(dot(p, vec2(2.81, -1.77)) + 0.94);
    return 0.5 + 0.18 * broad + 0.14 * lateral + 0.09 * fine;
}

float veil(float d, float width) {
    float dist = d / width;
    return exp(-dist * dist);
}

vec3 waveColor(vec2 uv) {
    float t = dalgaMotion.x * 0.81;
    float drive = dalgaMotion.y;
    float bass = dalgaMotion.z;
    float treble = dalgaMotion.w;
    float seed = dalgaGeometry.y;
    vec2 p = (uv - 0.5) * vec2(clamp(dalgaGeometry.x, 0.75, 2.55), 1.0) * 2.0;
    vec2 q = p;
    q.x *= 1.10;
    q.y *= 0.95;
    vec2 bend = vec2(softCurrent(q * 1.65 + vec2(t * 0.46, seed)),
                     softCurrent(q * 1.72 + vec2(seed, -t * 0.39))) - 0.5;
    q += bend * (0.64 + drive * 0.31 + dalgaPulse * 0.10);
    float slow = softCurrent(q * 2.4 + vec2(seed * 0.43 - t * 0.23, t * 0.31));
    float detail = softCurrent(q * 4.4 + vec2(t * 0.37, -seed * 0.54 + t * 0.29));
    float drift = softCurrent(vec2(t * 0.41, seed + 2.0)) - 0.5;
    float radius = length(q * vec2(1.22, 0.91));
    float envelope = 0.73 + drive * 0.06 + bass * 0.12 + dalgaPulse * 0.042;
    float ragged = radius + (slow - 0.5) * 0.46 + (detail - 0.5) * 0.17;
    float body = 1.0 - smoothstep(envelope - 0.18, envelope + 0.19, ragged);
    float haze = 1.0 - smoothstep(envelope - 0.10, envelope + 0.52, ragged);

    // Two overlapping soft folds are advected by the same flow field.
    vec2 a = (q - vec2(0.11 + drift * 0.31, 0.11)) * vec2(1.13, 0.92);
    vec2 b = (q - vec2(-0.16 - drift * 0.28, -0.34)) * vec2(1.04, 0.96);
    float fold = length(a) + (slow - 0.52) * 0.49;
    float crown = length(b) + (detail - 0.45) * 0.19;
    float inner = 1.0 - smoothstep(0.32, 0.74, fold);
    float cap = (1.0 - smoothstep(0.29, 0.86, crown)) *
        (1.0 - smoothstep(-0.21, 0.44, q.y + (slow - 0.5) * 0.51));
    float seam = veil(fold - 0.39 - bass * 0.055, 0.016 + (1.0 - drive) * 0.038);
    seam *= smoothstep(0.27, 0.73, slow + detail * 0.24);

    vec3 color = vec3(0.070, 0.065, 0.078);
    color += haze * (dalgaMist * 0.24 + dalgaEdge * cap * 0.22);
    color += body * (dalgaMist * (0.28 + 0.20 * detail) +
                     dalgaCore * inner * (0.40 + 0.33 * drive + 0.12 * bass));
    color = mix(color, dalgaEdge * (0.72 + drive * 0.13), cap * haze * 0.84);
    color += mix(dalgaCore, dalgaEdge, cap) * seam * body * (0.08 + drive * 0.32 + dalgaPulse * 0.08);

    // Carry light outward from the warped edge in broad, drifting patches.
    float edgeDistance = mix(ragged, radius, 0.35) - envelope;
    float outward = max(edgeDistance, 0.0);
    vec2 direction = q / max(radius, 0.001);
    vec2 tangent = vec2(-direction.y, direction.x);
    vec2 flow = direction + tangent * outward * (0.50 + 0.68 * drift);
    float spread = smoothstep(0.34, 0.73,
        softCurrent(flow * 1.62 + vec2(seed * 0.41 - t * 0.31, t * 0.38)));
    float reach = 0.23 + 0.28 * drive + 0.37 * spread + 0.15 * bass;
    float fade = smoothstep(-0.17, 0.20, edgeDistance) *
        (1.0 - smoothstep(0.06, reach, outward));
    float mist = 0.40 + 0.24 * smoothstep(0.0, reach, outward);
    vec3 lightColor = mix(mix(dalgaCore, dalgaEdge, cap), dalgaMist, mist);
    color += lightColor * spread * fade * smoothstep(0.035, 0.62, drive) * (0.38 + 0.14 * treble);

    // Small spatial dither softens gradient banding without temporal flicker.
    color += (grainHash(gl_FragCoord.xy) - 0.5) / 255.0;
    return clamp(color, 0.0, 1.0);
}
