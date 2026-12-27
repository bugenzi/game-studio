// The PS1 frame buffer: 15-bit colour with an ordered 4x4 dither.
shader_type canvas_item;

uniform sampler2D screen : hint_screen_texture, filter_nearest, repeat_disable;
uniform float strength = 1.0;
uniform float grain = 0.035;
uniform float saturation = 1.0;
uniform float vignette = 0.0;

float bayer(ivec2 p) {
	int m[16] = int[](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
	return (float(m[(p.y & 3) * 4 + (p.x & 3)]) + 0.5) / 16.0 - 0.5;
}

void fragment() {
	vec3 c = texture(screen, SCREEN_UV).rgb;
	c = mix(vec3(dot(c, vec3(0.30, 0.59, 0.11))), c, saturation);
	c *= 1.0 - vignette * smoothstep(0.35, 0.85, length(SCREEN_UV - 0.5));
	float noise = fract(sin(dot(floor(FRAGCOORD.xy) + floor(TIME * 12.0) * 7.0, vec2(12.9898, 78.233))) * 43758.5453);
	c += (noise - 0.5) * grain;
	c += bayer(ivec2(FRAGCOORD.xy)) / 31.0 * strength;
	COLOR = vec4(floor(clamp(c, 0.0, 1.0) * 31.0 + 0.5) / 31.0, 1.0);
}
