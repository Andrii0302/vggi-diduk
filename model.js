'use strict';

/*
 * Richmond's Minimal Surface
 *
 * Polar parametrization (r > 0, phi in [0, 2*PI]):
 *   x(r, phi) = -cos(phi) / (2r) - r^3 * cos(3*phi) / 6
 *   y(r, phi) = -sin(phi) / (2r) + r^3 * sin(3*phi) / 6
 *   z(r, phi) =  r * cos(phi)
 *
 * The surface has a singularity at r = 0, so r is taken from [rMin, rMax].
 * U parameter  -> r,   V parameter -> phi.
 */
function Richmond(r, phi) {
    return [
        -Math.cos(phi) / (2 * r) - Math.pow(r, 3) * Math.cos(3 * phi) / 6,
        -Math.sin(phi) / (2 * r) + Math.pow(r, 3) * Math.sin(3 * phi) / 6,
        r * Math.cos(phi)
    ];
}

const RichmondParams = {
    rMin:   0.4,
    rMax:   1.6,
    phiMin: 0,
    phiMax: 2 * Math.PI,
    uLines: 20,     // number of U polylines (r = const)
    vLines: 48,     // number of V polylines (phi = const)
    uSteps: 120,    // vertices per U polyline
    vSteps: 60,     // vertices per V polyline
    scale:  1.1
};


/*
 * Builds wireframe data for the surface.
 *
 * Data structure:
 *   vertices - one flat array [x0,y0,z0, x1,y1,z1, ...] holding all vertices
 *              of all polylines, U polylines first, then V polylines.
 *   uLines   - array of {offset, count}: each entry describes one U polyline
 *              (r = const, phi varies) as a range of vertices inside 'vertices'.
 *   vLines   - array of {offset, count}: same for V polylines
 *              (phi = const, r varies).
 */
function CreateSurfaceData(p = RichmondParams) {
    let vertices = [];
    let uLines = [];
    let vLines = [];

    function pushVertex(r, phi) {
        let v = Richmond(r, phi);
        vertices.push(v[0] * p.scale, v[1] * p.scale, v[2] * p.scale);
    }

    // U polylines: r fixed, phi runs over its whole range.
    for (let i = 0; i <= p.uLines; i++) {
        let r = p.rMin + (p.rMax - p.rMin) * i / p.uLines;
        let offset = vertices.length / 3;
        for (let j = 0; j <= p.uSteps; j++) {
            let phi = p.phiMin + (p.phiMax - p.phiMin) * j / p.uSteps;
            pushVertex(r, phi);
        }
        uLines.push({ offset: offset, count: p.uSteps + 1 });
    }

    // V polylines: phi fixed, r runs over its whole range.
    // phi = 2*PI duplicates phi = 0, so the last line is skipped.
    for (let i = 0; i < p.vLines; i++) {
        let phi = p.phiMin + (p.phiMax - p.phiMin) * i / p.vLines;
        let offset = vertices.length / 3;
        for (let j = 0; j <= p.vSteps; j++) {
            let r = p.rMin + (p.rMax - p.rMin) * j / p.vSteps;
            pushVertex(r, phi);
        }
        vLines.push({ offset: offset, count: p.vSteps + 1 });
    }

    return { vertices: vertices, uLines: uLines, vLines: vLines };
}


// Constructor
function Model(name) {
    this.name = name;
    this.iVertexBuffer = gl.createBuffer();
    this.uLines = [];
    this.vLines = [];

    this.uColor = [1.0, 0.85, 0.1, 1.0];   // U polylines - yellow
    this.vColor = [0.2, 0.8, 1.0, 1.0];    // V polylines - cyan

    this.BufferData = function(data) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.vertices), gl.STATIC_DRAW);

        this.uLines = data.uLines;
        this.vLines = data.vLines;
    }

    this.Draw = function() {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribVertex);

        gl.uniform4fv(shProgram.iColor, this.uColor);
        for (let line of this.uLines) {
            gl.drawArrays(gl.LINE_STRIP, line.offset, line.count);
        }

        gl.uniform4fv(shProgram.iColor, this.vColor);
        for (let line of this.vLines) {
            gl.drawArrays(gl.LINE_STRIP, line.offset, line.count);
        }
    }
}
