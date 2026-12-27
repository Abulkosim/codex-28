export const surfaceShader = /* glsl */ `
precision highp float;
uniform sampler2D weather, bands, craters;
uniform vec2 resolution, seed, tilt, eye, turn;
uniform vec3 sun, dark, middle, pale, ringColor;
uniform float radius, scale, detail, turbulence, air, intensity, density;
uniform int kind, moons;
#ifdef BAKING
float elevation, roughness;
#endif

const float tau = 6.2831853;
float saturate(float x) { return clamp(x, 0., 1.); }
vec3 palette(float h) {
  return mix(mix(dark, middle, smoothstep(0., 0.58, h)),
             pale, smoothstep(0.42, 1., h));
}
float noise(vec2 p) { return textureLod(weather,p,0.).r - 0.5; }
float coarse(vec2 p) { return textureLod(weather,p,0.).g - 0.5; }
vec2 curl(vec2 p) { return textureLod(weather,p,0.).ba - 0.5; }
float grain(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z) - 0.5;
}

vec3 gas(vec2 uv) {
  // Advect a stack of cloud decks through the curl of a periodic potential.
  // Longitude wraps after one turn, including at the edges of the vortices.
  vec2 p = uv + seed * vec2(1.,0.12);
  float motion = smoothstep(-.2,.25,noise(p * vec2(1.,4.)));
  vec2 d = vec2(fract(uv.x + .565) - .5, uv.y - .019);
  d.y *= 2.1;
  float spin = turbulence * 10.7 * exp(-dot(d,d)*970.);
  vec2 whirl = mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*d-d;
  p += whirl * vec2(1., 0.476);
  float amount = turbulence * .067 * (.16 + .97 * motion);
  vec2 v = p * vec2(1., 4.) + seed;
  v += curl(p*vec2(4.,8.))*.009;
  for (int i = 0; i < 4; i++) {
    vec2 speed = curl(v);
    v -= speed * amount;
    p -= speed * amount * vec2(1., .20);
  }
  p += curl(p * vec2(5.,12.)) * amount * vec2(.19, .072);
  p += curl(p * vec2(13.,32.)) * amount * vec2(.072,.031);
  float lat = p.y;
  vec2 wind = vec2(p.x + coarse(p * vec2(1.,10.)) * .009, lat);
  float wide = coarse(vec2(.37,lat * 2.8));
  float medium = noise(wind * vec2(1., 7.));
  float streak = noise(wind * vec2(2., 24.));
  float high = noise(wind * vec2(5., 67.));
  float storm = noise(v * 2.);
  float shape = .54 + 1.04 * wide + medium * (.34 + .6 * detail) + storm * (.4 * detail);
  shape += (1.28 * detail) * (.35 * streak + .16 * high);
#ifdef BAKING
  // Taper longitudinal variation into small polar caps where all meridians meet.
  float cap = smoothstep(.238,.25,abs(uv.y));
  shape = mix(shape, .54 + .85 * coarse(vec2(.37,(uv.y+seed.y*.12)*2.8)), cap);
  elevation = saturate(.19 + .58 * shape + (streak + storm) * .065 * (1.-cap));
  roughness = saturate(.84 + .11 * (elevation-.5) + .08 * storm * (1.-cap));
  return palette(shape) * (1. + (streak + high + storm) * (.04 + .305 * detail) * (1.-cap));
#else
  return palette(shape) * (1. + (streak + high + storm) * (.04 + .305 * detail));
#endif
}

// Blend three planar projections. This avoids stretching the relief at the
// poles, and keeps mountains and coastlines continuous through a full spin.
vec4 reliefMap(vec3 p, vec3 w) {
  return (w.x * textureLod(weather,p.yz,0.)
        + w.y * textureLod(weather,p.zx,0.)
        + w.z * textureLod(weather,p.xy,0.)) - .5;
}
float impact(vec2 p) {
  return textureLod(craters,p,0.).r - .55;
}
vec3 slopeNormal(float h) {
  vec2 slope = vec2(dFdx(h),dFdy(h));
  return vec3(mat2(tilt.x,-tilt.y,tilt.y,tilt.x)*slope,0.);
}
vec3 terrain(vec3 q, vec3 n, out vec3 emission, out vec3 bump) {
  vec3 w = q * q;
  w *= w;
  w /= w.x + w.y + w.z;
  vec3 p = q* .125 + seed.xyx;
  vec4 drift = reliefMap(p*1.8,w);
  p += turbulence * .018 * drift.gba;
  vec4 base = reliefMap(p,w);
  vec4 fine = reliefMap(p * 4.4,w);
  vec4 rock = reliefMap(p * 18.,w);
  float land = base.r + .39 * fine.g;
  float grit = (fine.r + .58 * rock.r) * (.2 + detail);
  float height = .38 - abs(land * 1.4 + .22 * grit);
  float h = .48 + .82 * land + .34 * grit + .28 * height;
  vec3 c;
  float relief = height * .72 + grit * .23;
  float gleam = saturate(dot(n,normalize(sun+vec3(0.,0.,1.))));
#ifdef BAKING
  gleam = 0.;
#endif
  emission = vec3(0.);
  if (kind == 1) {
    vec3 r = q * .55 + seed.xxy + rock.gba * .0015;
    float dents = dot(w,vec3(impact(r.yz),impact(r.zx),impact(r.xy)));
    relief = .42 * relief + dents * 1.95;
    c = palette(h + .4 * dents);
#ifdef BAKING
    elevation = saturate(.52 + .77 * relief + .12 * land);
    roughness = saturate(.76 + .28 * grit + .1 * dents);
#endif
  } else if (kind == 2) {
    float fault = abs(base.g + .074 * grit + .22 * fine.g);
    float crack = exp(-fault * 82.);
    c = palette(.57 + .97 * land + .39 * grit - .43 * crack + .22 * height + .42 * drift.r);
    c += vec3(.82,.97,1.) * pow(gleam, 29.) * (.15 + grit * .13);
    relief -= .19 * crack;
#ifdef BAKING
    elevation = saturate(.47 + .83 * relief + .27 * land);
    roughness = saturate(.36 + .23 * grit + .32 * crack - .39 * land);
#endif
  } else if (kind == 3) {
    float beach = smoothstep(.131,.16,land);
    float shoals = smoothstep(-.12,.17,land);
    float pole = smoothstep(.81,.95,abs(q.y)+grit*.12);
    float shine = pow(gleam, 47.) * (1. - beach);
    vec3 ocean = mix(dark,middle,.05 + .97 * shoals) + vec3(.68,.77,1.) * shine * (.63 + grit);
    vec3 soil = palette(.68 + .51 * grit + .16 * land) * vec3(.89,.93,.76);
    c = mix(ocean,soil,beach);
    c = mix(c, vec3(.92,.96,1.), pole);
    vec3 flow = q * vec3(.28,.53,.28) + seed.yxy;
    flow += turbulence * (.17 * drift.gba + .045 * base.gba);
    float weatherFront = reliefMap(flow,w).r + .16 * rock.g;
    float cloud = smoothstep(-.03,.34,weatherFront + .13*grit);
    c = mix(c, vec3(.95,.97,1.), cloud);
    relief *= beach * (1.-cloud);
#ifdef BAKING
    elevation = saturate(.5 + beach * (.055 + (land - .16) * .52 + .14 * grit) + .04 * pole);
    roughness = mix(mix(mix(.135, .74 + .27 * grit, beach), .46, pole), .91, cloud);
#endif
  } else {
    float fault = abs(base.g + .09 * grit + .24 * fine.g);
    float magma = exp(-fault * 46.) * smoothstep(-.27,.03,drift.r);
    float lava = .76 * exp(-abs(land+.13) * 49.) + .39 * exp(-abs(land+.13) * 9.);
    float magmaFlow = exp(-abs(fine.g + .079 * grit)*67.) * smoothstep(.09,.35,drift.g);
    float heat = (.83 * magma + lava + .87 * magmaFlow) * (.83 + .49 * grit) * (.49 + .5 * n.z);
    emission = mix(middle * 1.03, pale, smoothstep(.18,.96,heat)) * min(heat * 1.7,1.23);
    c = dark * (1.24 + grit) + vec3(.12,.11,.13) * saturate(.25 + height + grit);
    relief -= heat * .17;
#ifdef BAKING
    elevation = saturate(.48 + .96 * relief - .11 * heat);
    roughness = mix(.82 + .22 * grit, .24, saturate(heat * 1.8));
#endif
  }
  bump = slopeNormal(relief) * (.6 + detail * 2.2) * clamp(scale/330.,.45,2.5);
  return c;
}
`

export const fragmentShader = /* glsl */ `#version 300 es
${surfaceShader}
uniform vec2 shift;
out vec4 fragColor;

vec3 ringAt(float r, float blur) {
  float width = radius - 1.083;
  float x = (r - 1.083) / width;
  vec3 band = textureLod(bands,vec2(x,.5),max(0.,log2(2048.*blur/width))).rgb;
  return band * smoothstep(-.01,.01,min(x,1.-x));
}
vec4 over(vec4 front, vec4 back) {
  return front + back * (1.-front.a);
}

void main() {
  float px = 1. / scale;
  vec2 screen = (gl_FragCoord.xy - .5 * resolution - shift) * px;
  vec2 xy = mat2(tilt.x,-tilt.y,tilt.y,tilt.x) * screen;
  vec3 axis = vec3(0.,eye.x, eye.y);
  float dist = length(xy);
  if (dist > max(1.51,radius+.01)) { fragColor=vec4(0.); return; }
  float dust = grain(gl_FragCoord.xy);
  vec4 surface = vec4(0.);
  float light = dot(vec3(xy/max(.001,dist),0.), sun);
  vec3 haze = mix(vec3(.26,.45,.82),vec3(.78,.91,1.),smoothstep(.24,.97,light));
  if (kind == 4) haze = mix(middle,pale,.17 * max(0.,light));
  float glow = air * (0.11 + 1.5 * pow(max(0.,light),1.5)) * intensity;
  if (dist < 1.5) {
    if (kind == 4) glow += air * .92;
    float altitude = max(0.,dist-1.);
    float width = .002 + air * .036;
    float scatter = glow * (.88 * exp(-altitude / width) + .24 * exp(-altitude / (width * 6.)));
    surface = vec4(haze,1.) * saturate(scatter * 1.15) * (1.-smoothstep(1.24,1.5,dist));
  }
  // Continue relief evaluation over the full 2x2 derivative quad at the limb.
  if (dist < 1.+3.*px) {
    vec3 n = vec3(xy, sqrt(max(0.,1.-dot(xy,xy))));
    vec3 q = vec3(n.x,dot(n,axis),n.z*eye.x-n.y*eye.y);
    q.xz = mat2(turn.x,-turn.y,turn.y,turn.x)*q.xz;
    vec2 uv = vec2(atan(q.x,q.z), asin(clamp(q.y,-1.,1.))) / tau;
    vec3 bump = vec3(0.);
    vec3 emit = vec3(0.);
    vec3 color;
    if(kind == 0) color = gas(uv);
    else color = terrain(q,n,emit,bump);
    float solar = dot(n,sun);
    float lit = dot(normalize(n - bump),sun);
    float day = smoothstep(-.22,.32,solar);
    float shade = 1.;
    if (density>0. && abs(dot(axis,sun))>.0001) {
      float travel = -q.y / dot(axis,sun);
      vec3 hit = n + travel * sun;
      if (travel > 0.) shade -= ringAt(length(hit), .004+travel*.014).r * density * .59;
    }
    float diffuse = pow(saturate(solar*.88+.115),.72) * max(.08,1.06 + (lit-solar)*.82);
    float brightness = .034 + diffuse * intensity * shade + .05 * day;
    color *= brightness * mix(vec3(.83,.66,.61),vec3(1.03,1.,.99),smoothstep(.05,.89,solar));
    color += vec3(.022,.025,.043) * (1.-day);
    color += emit;
    color += haze * (glow + .075 * air) * (pow(1.-n.z,5.) * 1.3 + .22 * pow(1.-n.z,1.5));
    color += dust * (.027 + .073*detail) * brightness;
    surface = over(vec4(color,1.) * smoothstep(-.65,.65,(1.-dist)*scale),surface);
  }
  if (density > 0.) {
    float slope = (eye.y < 0. ? -1. : 1.) * max(px * 1.2,abs(eye.y));
    vec3 hit = vec3(xy, -xy.y * eye.x / slope);
    float r = length(hit);
    if (r > 1.07 && r < radius+.01) {
      float width = px * length(vec2(xy.x,xy.y/(slope*slope))) / r;
      vec3 belt = ringAt(r,width*1.12);
      float caster = max(0.,-dot(hit,sun));
      float occlusion = length(hit+sun*caster);
      float sunlit = smoothstep(1.02,1.22,occlusion);
      float brightness = (.48 + belt.g*.76) * (.14 + sunlit*.86) * (0.94 + .15 * dot(hit,sun)) * intensity;
      vec3 tint = mix(ringColor,vec3(.55,.62,.73),.69 * belt.b);
      vec3 color = (tint + dust * .14) * brightness;
      float opacity = saturate(belt.r*density);
      vec4 ring = vec4(color,1.) * opacity;
      surface = hit.z > 0. ? over(ring,surface) : over(surface,ring);
    }
  }
  for (int i = 0; i < 3; i++) {
    if (i >= moons) break;
    vec2 offset = i==0 ? vec2(-1.27,.49) : i==1 ? vec2(1.24,-.65) : vec2(.82,1.08);
    float size = i==0 ? .102 : i==1 ? .071 : .044;
    vec2 m = (screen-offset)/size;
    float radiusM = length(m);
    if (radiusM < 1.+3.*px/size) {
      vec3 n = vec3(mat2(tilt.x,-tilt.y,tilt.y,tilt.x)*m,sqrt(max(0.,1.-dot(m,m))));
      vec2 p = n.xy*.22+seed;
      float v = noise(p) + .47 * noise(p*3.) + .32 * noise(p*7.);
      float l = dot(n,sun);
      float crater = impact(p * .82);
      vec3 rock = normalize(n - slopeNormal(crater+.18*v)*3.);
      float shade = pow(saturate(l*.97+.03),.65) * intensity * max(0.,1. + .62 * (dot(rock,sun)-l));
      vec3 color = vec3(.94,.85,.78) * (.76 + v*.81 + dust*.14 + .74 * crater) * shade + vec3(.045,.048,.073);
      float opacity = smoothstep(-.6,.6,(1.-radiusM)*size*scale);
      surface = over(vec4(color,1.)*opacity,surface);
    }
  }
  fragColor = surface;
}
`
