/**
 * Runs the frames that `src/render/frame.blood` writes. It knows nothing about ducks or water: the game
 * names its own programs, meshes and targets, and says how each buffer is laid out.
 */
const [TARGET, RESOLVE, STATE, TEXTURE, PROGRAM, PARAMS, DRAW, UNIFORMS] = [1, 2, 3, 4, 5, 6, 7, 8];
const VERTEX_BYTES = 32;
const UNIFORM_BYTES = 1024;

export class Gpu {
  constructor(canvas, memory) {
    const gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    if (!gl) {
      throw new Error("This browser cannot show WebGL2, which the pool needs.");
    }
    this.gl = gl;
    this.canvas = canvas;
    this.memory = memory;
    this.reset();
  }

  /** Forgets everything on the GPU, at the start and after the browser lost it. */
  reset() {
    const { gl } = this;
    this.floatColor = Boolean(
      gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"),
    );
    this.maxSamples = gl.getParameter(gl.MAX_SAMPLES);
    this.layouts = new Map();
    this.programs = new Map();
    this.meshes = new Map();
    this.targets = new Map();
    this.shadow = gl.createSampler();
    gl.samplerParameteri(this.shadow, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.samplerParameteri(this.shadow, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.samplerParameteri(this.shadow, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.samplerParameteri(this.shadow, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.samplerParameteri(this.shadow, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.samplerParameteri(this.shadow, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.instances = gl.createBuffer();
    this.uniforms = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.uniforms);
    gl.bufferData(gl.UNIFORM_BUFFER, UNIFORM_BYTES, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.uniforms);
    gl.blendEquation(gl.FUNC_ADD);
  }

  layout(id, stride, instanced, numbers) {
    const attributes = [];
    for (let i = 0; i < numbers.length; i += 4) {
      const [location, count, bytes, offset] = numbers.subarray(i, i + 4);
      attributes.push({ location, count, bytes: bytes === 1, offset });
    }
    this.layouts.set(id, { stride, instanced: instanced === 1, attributes });
  }

  program(id, vertex, fragment) {
    const { gl } = this;
    const program = gl.createProgram();
    const shaders = [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ].map(([kind, source]) => {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = [
        ...shaders.map((shader) => gl.getShaderInfoLog(shader)),
        gl.getProgramInfoLog(program),
      ];
      throw new Error(`Shader program ${id}: ${logs.filter(Boolean).join("\n")}`);
    }
    const block = gl.getUniformBlockIndex(program, "Frame");
    if (block !== gl.INVALID_INDEX) {
      gl.uniformBlockBinding(program, block, 0);
    }
    gl.useProgram(program);
    for (let unit = 0; unit < 4; unit += 1) {
      gl.uniform1i(gl.getUniformLocation(program, `tex${unit}`), unit);
    }
    this.programs.set(id, { program, params: gl.getUniformLocation(program, "params") });
  }

  mesh(id, layoutId, vertices, indices) {
    const { gl } = this;
    const layout = this.layouts.get(layoutId);
    const buffers = [gl.createBuffer(), gl.createBuffer()];
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    this.meshes.set(id, { buffers, layout, count: indices.length, arrays: new Map() });
  }

  /** Points the attributes of a layout into the bound buffer. */
  point({ stride, instanced, attributes }, start) {
    const { gl } = this;
    for (const { location, count, bytes, offset } of attributes) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(
        location,
        count,
        bytes ? gl.UNSIGNED_BYTE : gl.FLOAT,
        bytes,
        stride,
        start + offset,
      );
      gl.vertexAttribDivisor(location, instanced ? 1 : 0);
    }
  }

  /** One vertex array for each mesh and kind of copy. */
  array(mesh, layoutId) {
    const { gl } = this;
    let array = mesh.arrays.get(layoutId);
    if (array) {
      gl.bindVertexArray(array);
      return;
    }
    array = gl.createVertexArray();
    mesh.arrays.set(layoutId, array);
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffers[0]);
    this.point(mesh.layout, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.buffers[1]);
  }

  /** Draws go to renderbuffers, and `resolve` copies them to textures that shaders can read. */
  target(id, width, height, samples, hdr) {
    const { gl } = this;
    const old = this.targets.get(id);
    if (old) {
      old.renderbuffers.forEach((buffer) => gl.deleteRenderbuffer(buffer));
      old.textures.forEach((texture) => gl.deleteTexture(texture));
      [old.draw, old.read].forEach((framebuffer) => gl.deleteFramebuffer(framebuffer));
    }
    const color = hdr && this.floatColor ? gl.RGBA16F : gl.RGBA8;
    const depth = gl.DEPTH_COMPONENT24;
    const places = [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT];
    const count = samples > 1 ? Math.min(samples, this.maxSamples) : 0;
    const draw = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, draw);
    const renderbuffers = [color, depth].map((format, i) => {
      const buffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, count, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, places[i], gl.RENDERBUFFER, buffer);
      return buffer;
    });
    const read = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, read);
    const textures = [color, depth].map((format, i) => {
      const texture = gl.createTexture();
      const filter = i === 0 ? gl.LINEAR : gl.NEAREST;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, places[i], gl.TEXTURE_2D, texture, 0);
      return texture;
    });
    this.targets.set(id, { draw, read, renderbuffers, textures, width, height });
  }

  resolve(id) {
    const { gl } = this;
    const { draw, read, width, height } = this.targets.get(id);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, draw);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, read);
    const both = gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT;
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, both, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, draw);
  }

  toggle(feature, on) {
    if (on === 1) {
      this.gl.enable(feature);
    } else {
      this.gl.disable(feature);
    }
  }

  frame(words, instances) {
    const { gl } = this;
    const floats = new Float32Array(words.buffer, words.byteOffset, words.length);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, instances, gl.STREAM_DRAW);
    let program = null;
    let at = 0;
    while (at < words.length) {
      const code = words[at];
      const a = at + 2;
      const end = a + words[at + 1];
      at = end;
      switch (code) {
        case TARGET: {
          const target = this.targets.get(words[a]);
          gl.bindFramebuffer(gl.FRAMEBUFFER, target?.draw ?? null);
          gl.viewport(
            0,
            0,
            target?.width ?? this.canvas.width,
            target?.height ?? this.canvas.height,
          );
          gl.depthMask(true);
          gl.clearColor(floats[a + 1], floats[a + 2], floats[a + 3], floats[a + 4]);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          break;
        }
        case RESOLVE:
          this.resolve(words[a]);
          break;
        case STATE:
          this.toggle(gl.DEPTH_TEST, words[a]);
          gl.depthMask(words[a + 1] === 1);
          this.toggle(gl.BLEND, Math.min(words[a + 2], 1));
          gl.blendFunc(gl.SRC_ALPHA, words[a + 2] === 2 ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
          this.toggle(gl.CULL_FACE, words[a + 3]);
          break;
        case TEXTURE: {
          const unit = words[a];
          const plane = words[a + 2];
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(
            gl.TEXTURE_2D,
            this.targets.get(words[a + 1]).textures[plane === 0 ? 0 : 1],
          );
          gl.bindSampler(unit, plane === 2 ? this.shadow : null);
          break;
        }
        case PROGRAM:
          program = this.programs.get(words[a]);
          gl.useProgram(program.program);
          break;
        case PARAMS:
          gl.uniform4fv(program.params, floats, a, end - a);
          break;
        case DRAW: {
          const mesh = this.meshes.get(words[a]);
          this.array(mesh, words[a + 1]);
          if (words[a + 1] !== 0) {
            gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
            this.point(this.layouts.get(words[a + 1]), words[a + 2] * 4);
          }
          const skip = a + 4 < end ? words[a + 4] : 0;
          gl.drawElementsInstanced(
            gl.TRIANGLES,
            mesh.count - skip,
            gl.UNSIGNED_INT,
            skip * 4,
            words[a + 3],
          );
          break;
        }
        case UNIFORMS:
          gl.bindBuffer(gl.UNIFORM_BUFFER, this.uniforms);
          gl.bufferSubData(gl.UNIFORM_BUFFER, 0, floats, a, end - a);
          break;
        default:
          throw new Error(`Unknown frame command ${code}`);
      }
    }
    gl.bindVertexArray(null);
  }

  imports() {
    const { memory } = this;
    return {
      host_gpu_layout: (id, stride, instanced, at, length) =>
        this.layout(id, stride, instanced, memory.words(at, length)),
      host_gpu_program: (id, vertex, vertexLength, fragment, fragmentLength) =>
        this.program(id, memory.text(vertex, vertexLength), memory.text(fragment, fragmentLength)),
      host_gpu_mesh: (id, layout, vertices, vertexCount, indices, indexCount) =>
        this.mesh(
          id,
          layout,
          memory.bytes(vertices, vertexCount * VERTEX_BYTES),
          memory.words(indices, indexCount),
        ),
      host_gpu_target: (id, width, height, samples, hdr) =>
        this.target(id, width, height, samples, hdr === 1),
      host_gpu_frame: (commands, commandCount, instances, instanceCount) =>
        this.frame(memory.words(commands, commandCount), memory.floats(instances, instanceCount)),
    };
  }
}
