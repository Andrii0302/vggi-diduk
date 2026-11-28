'use strict';

let gl;                         // The webgl context.
let surface;                    // A surface model
let shProgram;                  // A shader program
let spaceball;                  // A SimpleRotator object that lets the user rotate the view by mouse.
let lightProgram;               // A shader program for the light source marker
let lightBuffer;
let useNormalMap = true;        // toggled by a checkbox
let viewMode = 0;               // which layer is shown (see the View dropdown)                // A buffer holding the light source position

function deg2rad(angle) {
    return angle * Math.PI / 180;
}


// Constructor
function ShaderProgram(name, program) {

    this.name = name;
    this.prog = program;

    // Locations of the attribute variables in the shader program.
    this.iAttribVertex = -1;
    this.iAttribNormal = -1;
    this.iAttribTangent = -1;
    this.iAttribTexCoord = -1;
    // Locations of the uniform variables.
    this.iModelViewMatrix  = -1;
    this.iProjectionMatrix = -1;
    this.iNormalMatrix     = -1;
    this.iLightPosition    = -1;
    this.iUseNormalMap     = -1;
    this.iViewMode         = -1;
    this.iTexCenter        = -1;
    this.iTexAngle         = -1;

    this.Use = function() {
        gl.useProgram(this.prog);
    }
}


/* Point the texture is rotated around, in the (u, v) parameter space of the surface.
 * u runs along r, v runs along phi, both are normalized to [0, 1]. */
const texPoint = {
    u: 0.5,
    v: 0.0,
    angle: 0,       // rotation angle, radians
    step: 0.02,     // how far one key press moves the point

    // The same point in texture coordinates (s follows phi, t follows r)
    getTexCenter: function() {
        return [this.v * TexRepeat.s, this.u * TexRepeat.t];
    },
    // The same point in model coordinates, to draw a marker on the surface
    getModelPosition: function() {
        let p = RichmondParams;
        let r   = p.rMin + (p.rMax - p.rMin) * this.u;
        let phi = p.phiMin + (p.phiMax - p.phiMin) * this.v;
        return Richmond(r, phi).map(x => x * p.scale);
    },
    move: function(du, dv) {
        this.u = Math.min(1, Math.max(0, this.u + du));     // r has borders
        this.v = (this.v + dv + 1) % 1;                     // phi is periodic
        updateTexPointInfo();
    }
};

function updateTexPointInfo() {
    document.getElementById("pointInfo").textContent =
        "u = " + texPoint.u.toFixed(2) + ", v = " + texPoint.v.toFixed(2);
    document.getElementById("angleValue").textContent =
        Math.round(texPoint.angle * 180 / Math.PI) + "°";
}

/* Keyboard: A/D move the point along u, W/S along v */
function onKeyDown(e) {
    let handled = true;
    switch (e.key.toLowerCase()) {
        case "a": texPoint.move(-texPoint.step, 0); break;
        case "d": texPoint.move( texPoint.step, 0); break;
        case "w": texPoint.move(0,  texPoint.step); break;
        case "s": texPoint.move(0, -texPoint.step); break;
        default: handled = false;
    }
    if (handled) e.preventDefault();
}


/* Light source: moves along a circle around the surface (in model coordinates). */
const light = {
    radius: 2.2,        // radius of the circle
    height: 0.8,        // the circle lies in the plane z = height
    speed:  0.6,        // angular speed, radians per second
    angle:  0,
    animate: true,

    // Position in model coordinates
    getPosition: function() {
        return [this.radius * Math.cos(this.angle),
                this.radius * Math.sin(this.angle),
                this.height];
    }
};


/* Draws Richmond's minimal surface with Gouraud shading and the light marker. */
function draw() {
    gl.clearColor(0,0,0,1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    /* Single point perspective projection */
    let projection = m4.perspective(Math.PI/5, 1, 5, 15);

    /* Get the view matrix from the SimpleRotator object.*/
    let modelView = spaceball.getViewMatrix();

    let rotateToPointZero = m4.axisRotation([0.707,0.707,0], 0.7);
    let translateToPointZero = m4.translation(0,0,-10);

    let matAccum0 = m4.multiply(rotateToPointZero, modelView );
    let matAccum1 = m4.multiply(translateToPointZero, matAccum0 );

    /* Normals are transformed by the inverse transpose of the ModelView matrix */
    let normalMatrix = m4.transpose(m4.inverse(matAccum1));

    /* Light position: model coordinates -> view (eye) coordinates */
    let lightEye = m4.transformPoint(matAccum1, light.getPosition());

    // --- surface ---
    shProgram.Use();
    gl.uniformMatrix4fv(shProgram.iModelViewMatrix,  false, matAccum1);
    gl.uniformMatrix4fv(shProgram.iProjectionMatrix, false, projection);
    gl.uniformMatrix4fv(shProgram.iNormalMatrix,     false, normalMatrix);
    gl.uniform3fv(shProgram.iLightPosition, lightEye);
    gl.uniform1i(shProgram.iUseNormalMap, useNormalMap ? 1 : 0);
    gl.uniform1i(shProgram.iViewMode, viewMode);
    gl.uniform2fv(shProgram.iTexCenter, texPoint.getTexCenter());
    gl.uniform1f(shProgram.iTexAngle, texPoint.angle);

    surface.Draw();

    // --- light source marker ---
    lightProgram.Use();
    gl.uniformMatrix4fv(lightProgram.iProjectionMatrix, false, projection);
    gl.bindBuffer(gl.ARRAY_BUFFER, lightBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lightEye), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(lightProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(lightProgram.iAttribVertex);
    gl.uniform3fv(lightProgram.iMarkerColor, [1.0, 1.0, 0.6]);
    gl.drawArrays(gl.POINTS, 0, 1);

    // --- marker of the texture rotation point (drawn on the surface) ---
    let pointEye = m4.transformPoint(matAccum1, texPoint.getModelPosition());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pointEye), gl.DYNAMIC_DRAW);
    gl.uniform3fv(lightProgram.iMarkerColor, [0.1, 1.0, 0.2]);
    gl.drawArrays(gl.POINTS, 0, 1);
}


/* Animation loop: rotates the light around the surface */
let lastTime = 0;
function animate(time) {
    let dt = (time - lastTime) / 1000;
    lastTime = time;
    if (light.animate) {
        light.angle = (light.angle + light.speed * dt) % (2 * Math.PI);
    }
    draw();
    requestAnimationFrame(animate);
}


/* Rebuilds the mesh using the current slider values */
function rebuildSurface() {
    let uSegs = parseInt(document.getElementById("uSlider").value);
    let vSegs = parseInt(document.getElementById("vSlider").value);
    document.getElementById("uValue").textContent = uSegs;
    document.getElementById("vValue").textContent = vSegs;

    surface.BufferData(CreateSurfaceData(uSegs, vSegs));

    let triangles = surface.count / 3;
    let verts = (uSegs + 1) * (vSegs + 1);
    document.getElementById("stats").textContent =
        verts + " vertices, " + triangles + " triangles";
}


/* Loads an image into the given texture unit. Until the image arrives a
 * 1x1 neutral pixel is used (white / flat normal), so the page never breaks. */
function loadTexture(unit, url) {
    let tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    let neutral = (unit == 2) ? [128, 128, 255, 255] : [255, 255, 255, 255];
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(neutral));

    let image = new Image();
    image.onload = function() {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        // t grows with r, and the image Y axis is flipped, so that
        // +green of the normal map points along the bitangent (dP/dr)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);    // images are 512x512 (power of two)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        console.log("texture loaded: " + url);
    };
    image.onerror = function() { console.error("could not load " + url); };
    // The request is started from a separate task: in headless Chrome (SwiftShader)
    // an image request started in the same task as WebGL context creation fails at once.
    setTimeout(function() { image.src = url; }, 0);
}


/* Initialize the WebGL context. Called from init() */
function initGL() {
    let prog = createProgram( gl, vertexShaderSource, fragmentShaderSource );

    shProgram = new ShaderProgram('Textured Phong', prog);
    shProgram.Use();

    shProgram.iAttribVertex     = gl.getAttribLocation(prog, "vertex");
    shProgram.iAttribNormal     = gl.getAttribLocation(prog, "normal");
    shProgram.iAttribTangent    = gl.getAttribLocation(prog, "tangent");
    shProgram.iAttribTexCoord   = gl.getAttribLocation(prog, "texCoord");
    shProgram.iModelViewMatrix  = gl.getUniformLocation(prog, "ModelViewMatrix");
    shProgram.iProjectionMatrix = gl.getUniformLocation(prog, "ProjectionMatrix");
    shProgram.iNormalMatrix     = gl.getUniformLocation(prog, "NormalMatrix");
    shProgram.iLightPosition    = gl.getUniformLocation(prog, "lightPosition");
    shProgram.iUseNormalMap     = gl.getUniformLocation(prog, "useNormalMap");
    shProgram.iViewMode         = gl.getUniformLocation(prog, "viewMode");
    shProgram.iTexCenter        = gl.getUniformLocation(prog, "texCenter");
    shProgram.iTexAngle         = gl.getUniformLocation(prog, "texAngle");

    // texture units: 0 - diffuse, 1 - specular, 2 - normal
    gl.uniform1i(gl.getUniformLocation(prog, "diffuseMap"),  0);
    gl.uniform1i(gl.getUniformLocation(prog, "specularMap"), 1);
    gl.uniform1i(gl.getUniformLocation(prog, "normalMap"),   2);
    loadTexture(0, "textures/diffuse.png");
    loadTexture(1, "textures/specular.png");
    loadTexture(2, "textures/normal.png");

    let lprog = createProgram( gl, lightVertexShaderSource, lightFragmentShaderSource );
    lightProgram = new ShaderProgram('LightMarker', lprog);
    lightProgram.iAttribVertex     = gl.getAttribLocation(lprog, "vertex");
    lightProgram.iProjectionMatrix = gl.getUniformLocation(lprog, "ProjectionMatrix");
    lightProgram.iMarkerColor      = gl.getUniformLocation(lprog, "markerColor");
    lightBuffer = gl.createBuffer();

    surface = new Model('Richmond');
    rebuildSurface();

    gl.enable(gl.DEPTH_TEST);
}


/* Creates a program for use in the WebGL context gl, and returns the
 * identifier for that program.  If an error occurs while compiling or
 * linking the program, an exception of type Error is thrown.  The error
 * string contains the compilation or linking error.  If no error occurs,
 * the program identifier is the return value of the function.
 * The second and third parameters are strings that contain the
 * source code for the vertex shader and for the fragment shader.
 */
function createProgram(gl, vShader, fShader) {
    let vsh = gl.createShader( gl.VERTEX_SHADER );
    gl.shaderSource(vsh,vShader);
    gl.compileShader(vsh);
    if ( ! gl.getShaderParameter(vsh, gl.COMPILE_STATUS) ) {
        throw new Error("Error in vertex shader:  " + gl.getShaderInfoLog(vsh));
     }
    let fsh = gl.createShader( gl.FRAGMENT_SHADER );
    gl.shaderSource(fsh, fShader);
    gl.compileShader(fsh);
    if ( ! gl.getShaderParameter(fsh, gl.COMPILE_STATUS) ) {
       throw new Error("Error in fragment shader:  " + gl.getShaderInfoLog(fsh));
    }
    let prog = gl.createProgram();
    gl.attachShader(prog,vsh);
    gl.attachShader(prog, fsh);
    gl.linkProgram(prog);
    if ( ! gl.getProgramParameter( prog, gl.LINK_STATUS) ) {
       throw new Error("Link error in program:  " + gl.getProgramInfoLog(prog));
    }
    return prog;
}


/**
 * initialization function that will be called when the page has loaded
 */
function init() {
    let canvas;
    try {
        canvas = document.getElementById("webglcanvas");
        gl = canvas.getContext("webgl");
        if ( ! gl ) {
            throw "Browser does not support WebGL";
        }
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not get a WebGL graphics context.</p>";
        return;
    }
    try {
        initGL();  // initialize the WebGL graphics context
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not initialize the WebGL graphics context: " + e + "</p>";
        return;
    }

    spaceball = new TrackballRotator(canvas, draw, 0);

    document.getElementById("uSlider").addEventListener("input", rebuildSurface);
    document.getElementById("vSlider").addEventListener("input", rebuildSurface);
    document.getElementById("angleSlider").addEventListener("input", function() {
        texPoint.angle = parseInt(this.value) * Math.PI / 180;
        updateTexPointInfo();
    });
    window.addEventListener("keydown", onKeyDown);
    updateTexPointInfo();
    document.getElementById("viewSelect").addEventListener("change", function() {
        viewMode = parseInt(this.value);
    });
    document.getElementById("normalMapCheck").addEventListener("change", function() {
        useNormalMap = this.checked;
    });
    document.getElementById("animateLight").addEventListener("change", function() {
        light.animate = this.checked;
    });

    requestAnimationFrame(function(t) { lastTime = t; animate(t); });
}
