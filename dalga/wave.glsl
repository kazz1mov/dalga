// SPDX-License-Identifier: GPL-2.0-or-later

uniform vec4 dalgaMotion; // Flow time, playback drive, bass, treble.
uniform vec2 dalgaGeometry; // Aspect ratio and noise offset.
uniform vec3 dalgaCore;
uniform vec3 dalgaMist;
uniform vec3 dalgaEdge;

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

float lightTrail(vec2 p, float angle, float reach, float width, float curl) {
    vec2 direction = vec2(cos(angle), sin(angle));
    float onward = dot(p, direction);
    float across = dot(p, vec2(-direction.y, direction.x));
    float curve = max(0.0, onward - 0.18);
    float center = across - curl * curve * curve;
    float body = smoothstep(0.23, 0.55, onward);
    float tip = 1.0 - smoothstep(reach - 0.39, reach, onward);
    return veil(center, width * (1.0 - 0.30 * smoothstep(0.54, reach, onward))) *
        body * tip;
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
    q += bend * (0.64 + drive * 0.31);
    float slow = softCurrent(q * 2.4 + vec2(seed * 0.43 - t * 0.23, t * 0.31));
    float detail = softCurrent(q * 4.4 + vec2(t * 0.37, -seed * 0.54 + t * 0.29));
    float drift = softCurrent(vec2(t * 0.41, seed + 2.0)) - 0.5;
    float radius = length(q * vec2(1.22, 0.91));
    float envelope = 0.73 + drive * 0.06 + bass * 0.12;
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
    color += mix(dalgaCore, dalgaEdge, cap) * seam * body * (0.08 + drive * 0.32);

    float driftA = softCurrent(vec2(t * 0.65, seed * 0.47));
    float driftB = softCurrent(vec2(seed * 0.61, -t * 0.63));
    float first = smoothstep(0.28, 0.73, driftA + 0.10 * bass);
    float second = smoothstep(0.34, 0.75, driftB + 0.10 * treble);
    float third = smoothstep(0.37, 0.79, 1.0 - driftA + drift * 0.12);
    float reach = 0.91 + 0.28 * drive + 0.37 * bass;
    vec2 origin = vec2(drift * 0.18, -drift * 0.15);
    vec2 path = mix(p, q * vec2(0.88, 1.11), 0.28) - origin;
    float trail = first * lightTrail(path, -0.72 + driftB * 1.25, reach,
                                     0.037 + 0.012 * treble, 0.23 * (driftA - 0.5));
    trail += second * lightTrail(path, 2.24 + driftA * 1.30, reach * 0.96,
                                0.041, 0.30 * (driftB - 0.5));
    trail += third * lightTrail(path, -1.97 + driftB * 1.34, reach * 0.90,
                               0.045, 0.26 * (driftA - 0.5)) * 0.71;
    vec3 trailColor = mix(dalgaMist, mix(dalgaCore, dalgaEdge, cap), 0.59);
    color += trailColor * trail * smoothstep(0.035, 0.62, drive) * (0.26 + 0.20 * treble);

    // Small spatial dither softens gradient banding without temporal flicker.
    color += (grainHash(gl_FragCoord.xy) - 0.5) / 255.0;
    return clamp(color, 0.0, 1.0);
}
