'use strict';

let gl;                         // The webgl context.
let surface;                    // A surface model
let shProgram;                  // A shader program
let spaceball;                  // A SimpleRotator object that lets the user rotate the view by mouse.
let lightProgram;               // A shader program for the light source marker
let lightBuffer;                // A buffer holding the light source position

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
    // Locations of the uniform variables.
    this.iModelViewMatrix  = -1;
    this.iProjectionMatrix = -1;
    this.iNormalMatrix     = -1;
    this.iLightPosition    = -1;

    this.Use = function() {
        gl.useProgram(this.prog);
    }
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

    surface.Draw();

    // --- light source marker ---
    lightProgram.Use();
    gl.uniformMatrix4fv(lightProgram.iProjectionMatrix, false, projection);
    gl.bindBuffer(gl.ARRAY_BUFFER, lightBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lightEye), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(lightProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(lightProgram.iAttribVertex);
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
    let verts = (uSegs + 1) * vSegs;
    document.getElementById("stats").textContent =
        verts + " vertices, " + triangles + " triangles";
}


/* Initialize the WebGL context. Called from init() */
function initGL() {
    let prog = createProgram( gl, vertexShaderSource, fragmentShaderSource );

    shProgram = new ShaderProgram('Gouraud', prog);
    shProgram.Use();

    shProgram.iAttribVertex     = gl.getAttribLocation(prog, "vertex");
    shProgram.iAttribNormal     = gl.getAttribLocation(prog, "normal");
    shProgram.iModelViewMatrix  = gl.getUniformLocation(prog, "ModelViewMatrix");
    shProgram.iProjectionMatrix = gl.getUniformLocation(prog, "ProjectionMatrix");
    shProgram.iNormalMatrix     = gl.getUniformLocation(prog, "NormalMatrix");
    shProgram.iLightPosition    = gl.getUniformLocation(prog, "lightPosition");

    let lprog = createProgram( gl, lightVertexShaderSource, lightFragmentShaderSource );
    lightProgram = new ShaderProgram('LightMarker', lprog);
    lightProgram.iAttribVertex     = gl.getAttribLocation(lprog, "vertex");
    lightProgram.iProjectionMatrix = gl.getUniformLocation(lprog, "ProjectionMatrix");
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
    document.getElementById("animateLight").addEventListener("change", function() {
        light.animate = this.checked;
    });

    requestAnimationFrame(function(t) { lastTime = t; animate(t); });
}
