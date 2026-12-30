import * as THREE from 'three';

/** レンズのぼけ。ピントの合ったところから離れるほど、写真のようにやわらかくする */
export class Lens {
  private rt: THREE.WebGLRenderTarget;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: THREE.ShaderMaterial;

  constructor() {
    const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth });
    this.mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { img: { value: this.rt.texture }, dep: { value: depth }, px: { value: new THREE.Vector2() }, near: { value: 1 }, far: { value: 1 }, focus: { value: 100 }, amount: { value: 0 }, most: { value: 8 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vU; uniform sampler2D img, dep; uniform vec2 px; uniform float near, far, focus, amount, most;
        float dist(vec2 u){ float z = texture2D(dep, u).r * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
        float blur(float z){ return min(most, amount * abs(z - focus) / z); }
        void main(){
          vec3 c = texture2D(img, vU).rgb;
          float z = dist(vU); float r0 = blur(z);
          vec3 sum = c; float w = 1.0;
          float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
          if (most > 0.6) for (int i = 0; i < 28; i++) {
            float r = sqrt((float(i) + 0.5) / 28.0) * most; float a = float(i) * 2.3999632 + turn;
            vec2 u = vU + vec2(cos(a), sin(a)) * r * px;
            float zi = dist(u); float ri = blur(zi);
            if (zi > z) ri = min(ri, r0 * 1.5); // 奥のぼけが、手前の輪郭ににじまないように
            float k = smoothstep(r - 0.7, r + 0.7, ri);
            sum += min(texture2D(img, u).rgb, vec3(12.0)) * k; w += k;
          }
          c = sum / w;
          vec2 v = vU - 0.5; c *= 1.0 - 0.42 * smoothstep(0.12, 0.62, dot(v, v) * 1.3);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.quad.material = this.mat;
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: number) {
    const s = r.getDrawingBufferSize(new THREE.Vector2());
    if (this.rt.width !== s.x || this.rt.height !== s.y) this.rt.setSize(s.x, s.y);
    const u = this.mat.uniforms;
    u.px.value.set(1 / s.x, 1 / s.y); u.near.value = camera.near; u.far.value = camera.far; u.focus.value = focus;
    const strength = 0.017 * s.y * Math.min(1, 95 / focus);
    u.amount.value = strength; u.most.value = Math.min(0.0095 * s.y, strength);
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }
}
