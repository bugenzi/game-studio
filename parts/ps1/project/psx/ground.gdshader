// The ground. Unlike the models it is lit per pixel, so long shadows and soft hills stay clean.
shader_type spatial;
render_mode diffuse_lambert, specular_disabled, cull_back;

uniform vec3 base = vec3(0.30, 0.27, 0.21);
uniform vec3 patch_colour = vec3(0.20, 0.23, 0.14);  // what grows or lies on it here and there
uniform float patches = 0.55;  // 0 none, 1 everywhere
uniform float roughness = 0.16;  // how strong the grain is close to you

varying vec3 world;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
}

void vertex() { world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	float close = 1.0 - smoothstep(6.0, 45.0, length(VERTEX));
	float lies = noise(world.xz * 0.16) * 0.7 + noise(world.xz * 0.9) * 0.3;
	float grain = hash(floor(world.xz * 14.0)) - 0.5;
	ALBEDO = mix(base, patch_colour, smoothstep(1.0 - patches - 0.08, 1.0 - patches + 0.08, lies)) * (1.0 + grain * roughness * (0.35 + close));
	ROUGHNESS = 1.0;
}
