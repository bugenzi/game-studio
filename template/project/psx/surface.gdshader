// The PS1 look on a surface: vertices snap to a coarse grid (the wobble), textures slide because
// they are not corrected for perspective, light is worked out per vertex, texels stay square.
shader_type spatial;
render_mode vertex_lighting, specular_disabled, cull_back, shadows_disabled;

uniform sampler2D albedo_tex : source_color, filter_nearest, repeat_enable, hint_default_white;
uniform vec4 tint : source_color = vec4(1.0);
uniform vec3 glow : source_color = vec3(0.0);
uniform float snap = 320.0;
uniform float affine = 1.0;
uniform vec2 uv_scale = vec2(1.0);

varying vec3 warped;

void vertex() {
	vec4 clip = PROJECTION_MATRIX * MODELVIEW_MATRIX * vec4(VERTEX, 1.0);
	if (clip.w > 0.0) {
		vec2 grid = vec2(snap, snap * 0.5625);
		clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
	}
	POSITION = clip;
	UV *= uv_scale;
	warped = vec3(UV * clip.w, clip.w);
}

void fragment() {
	vec2 uv = mix(UV, warped.xy / warped.z, affine);
	vec4 c = texture(albedo_tex, uv) * tint * COLOR;
	ALBEDO = c.rgb;
	EMISSION = glow * c.rgb;
	ROUGHNESS = 1.0;
}
