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
 * U parameter -> r, V parameter -> phi.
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
    scale:  1.1
};


/*
 * Builds an indexed triangle mesh of the surface.
 *
 *   uSegs - number of segments along U (r):   uSegs + 1 rows of vertices
 *   vSegs - number of segments along V (phi): vSegs columns of vertices
 *
 * phi is periodic, so the column phi = 2*PI is not stored: the last column
 * is connected back to column 0 by the indices. This way the vertices on the
 * seam are shared and get correct (smooth) averaged normals.
 *
 * Vertex (i, j) has index i * vSegs + j.
 *
 * Returns:
 *   vertices - flat array [x,y,z, ...]
 *   normals  - flat array [nx,ny,nz, ...], one normal per vertex
 *   indices  - flat array [a,b,c, ...], three indices per triangle
 */
function CreateSurfaceData(uSegs, vSegs, p = RichmondParams) {
    let vertices = [];
    let indices = [];

    for (let i = 0; i <= uSegs; i++) {
        let r = p.rMin + (p.rMax - p.rMin) * i / uSegs;
        for (let j = 0; j < vSegs; j++) {
            let phi = p.phiMin + (p.phiMax - p.phiMin) * j / vSegs;
            let v = Richmond(r, phi);
            vertices.push(v[0] * p.scale, v[1] * p.scale, v[2] * p.scale);
        }
    }

    // Every grid cell (i, j) is split into two triangles:
    //
    //   d(i, j+1) ---- c(i+1, j+1)
    //       |        /   |
    //       |      /     |
    //       |    /       |
    //   a(i, j) ------ b(i+1, j)
    //
    for (let i = 0; i < uSegs; i++) {
        for (let j = 0; j < vSegs; j++) {
            let jn = (j + 1) % vSegs;
            let a = i * vSegs + j;
            let b = (i + 1) * vSegs + j;
            let c = (i + 1) * vSegs + jn;
            let d = i * vSegs + jn;
            indices.push(a, b, c);
            indices.push(a, c, d);
        }
    }

    let normals = CalcFacetAreaWeightedNormals(vertices, indices);

    return { vertices: vertices, normals: normals, indices: indices };
}


/*
 * Facet Area Weighted Average vertex normals.
 *
 * For a triangle (A, B, C) the cross product (B - A) x (C - A) is
 * perpendicular to the facet, and its length equals 2 * area of the facet.
 * So adding the *unnormalized* cross product to each of the three vertices
 * is the same as adding the unit facet normal multiplied by the facet area
 * (the common factor 2 disappears after normalization).
 *
 * After all facets are processed, each accumulated vertex normal is normalized.
 */
function CalcFacetAreaWeightedNormals(vertices, indices) {
    let normals = new Array(vertices.length).fill(0);

    for (let t = 0; t < indices.length; t += 3) {
        let ia = indices[t] * 3, ib = indices[t + 1] * 3, ic = indices[t + 2] * 3;

        let e1 = [vertices[ib]     - vertices[ia],
                  vertices[ib + 1] - vertices[ia + 1],
                  vertices[ib + 2] - vertices[ia + 2]];
        let e2 = [vertices[ic]     - vertices[ia],
                  vertices[ic + 1] - vertices[ia + 1],
                  vertices[ic + 2] - vertices[ia + 2]];

        // |n| = 2 * area, i.e. this is an area-weighted facet normal
        let n = m4.cross(e1, e2);

        for (let k of [ia, ib, ic]) {
            normals[k]     += n[0];
            normals[k + 1] += n[1];
            normals[k + 2] += n[2];
        }
    }

    for (let k = 0; k < normals.length; k += 3) {
        let len = Math.hypot(normals[k], normals[k + 1], normals[k + 2]);
        if (len > 0) {
            normals[k] /= len;
            normals[k + 1] /= len;
            normals[k + 2] /= len;
        }
    }

    return normals;
}


// Constructor
function Model(name) {
    this.name = name;
    this.iVertexBuffer = gl.createBuffer();
    this.iNormalBuffer = gl.createBuffer();
    this.iIndexBuffer  = gl.createBuffer();
    this.count = 0;

    this.BufferData = function(data) {
        if (data.vertices.length / 3 > 65536) {
            throw new Error("Too many vertices for 16-bit indices");
        }

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.vertices), gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.normals), gl.STATIC_DRAW);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(data.indices), gl.STATIC_DRAW);

        this.count = data.indices.length;
    }

    this.Draw = function() {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribVertex);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.vertexAttribPointer(shProgram.iAttribNormal, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribNormal);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);

        gl.disableVertexAttribArray(shProgram.iAttribNormal);
    }
}
