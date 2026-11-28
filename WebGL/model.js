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
 * Analytic partial derivatives of the surface (already multiplied by scale).
 *   dP/dr   - tangent along U
 *   dP/dphi - tangent along V
 */
function RichmondDerivatives(r, phi, k) {
    let c = Math.cos(phi), s = Math.sin(phi), c3 = Math.cos(3 * phi), s3 = Math.sin(3 * phi);
    let dr   = [ c / (2 * r * r) - r * r * c3 / 2,
                 s / (2 * r * r) + r * r * s3 / 2,
                 c ];
    let dphi = [ s / (2 * r) + Math.pow(r, 3) * s3 / 2,
                -c / (2 * r) + Math.pow(r, 3) * c3 / 2,
                -r * s ];
    return { dr: dr.map(x => x * k), dphi: dphi.map(x => x * k) };
}

// Texture repeats over the whole surface
const TexRepeat = { s: 5, t: 2 };


/*
 * Builds an indexed triangle mesh of the surface.
 *
 *   uSegs - number of segments along U (r):   uSegs + 1 rows of vertices
 *   vSegs - number of segments along V (phi): vSegs + 1 columns of vertices
 *
 * Unlike PA2, the column phi = 2*PI is stored again (a duplicate of column 0).
 * It is required by the texture coordinates: s goes from 0 to TexRepeat.s
 * and must not wrap back to 0 inside a triangle. The normals of the two seam
 * columns are merged, so the lighting stays seamless.
 *
 * Vertex (i, j) has index i * (vSegs + 1) + j.
 *
 * Per vertex attributes:
 *   vertices  - [x,y,z]
 *   normals   - [nx,ny,nz]  facet area weighted average (as in PA2)
 *   tangents  - [tx,ty,tz,w] tangent = dP/dphi (direction of texture axis s),
 *               w = +-1 handedness: bitangent = w * cross(N, T) points along dP/dr
 *               (direction of texture axis t)
 *   texCoords - [s,t]
 */
function CreateSurfaceData(uSegs, vSegs, p = RichmondParams) {
    let vertices = [], tangents = [], dRdr = [], texCoords = [], indices = [];
    let cols = vSegs + 1;

    for (let i = 0; i <= uSegs; i++) {
        let r = p.rMin + (p.rMax - p.rMin) * i / uSegs;
        for (let j = 0; j <= vSegs; j++) {
            let phi = p.phiMin + (p.phiMax - p.phiMin) * j / vSegs;
            let v = Richmond(r, phi);
            vertices.push(v[0] * p.scale, v[1] * p.scale, v[2] * p.scale);

            let d = RichmondDerivatives(r, phi, p.scale);
            tangents.push(...m4.normalize(d.dphi));
            dRdr.push(...d.dr);

            texCoords.push(j / vSegs * TexRepeat.s, i / uSegs * TexRepeat.t);
        }
    }

    for (let i = 0; i < uSegs; i++) {
        for (let j = 0; j < vSegs; j++) {
            let a = i * cols + j;
            let b = (i + 1) * cols + j;
            let c = (i + 1) * cols + j + 1;
            let d = i * cols + j + 1;
            indices.push(a, b, c);
            indices.push(a, c, d);
        }
    }

    let normals = CalcFacetAreaWeightedNormals(vertices, indices, uSegs, vSegs);

    // handedness of the tangent frame
    let tan4 = [];
    for (let k = 0; k < vertices.length; k += 3) {
        let N = normals.slice(k, k + 3), T = tangents.slice(k, k + 3);
        let w = m4.dot(m4.cross(N, T), dRdr.slice(k, k + 3)) < 0 ? -1 : 1;
        tan4.push(T[0], T[1], T[2], w);
    }

    return { vertices: vertices, normals: normals, tangents: tan4,
             texCoords: texCoords, indices: indices };
}


/*
 * Facet Area Weighted Average vertex normals.
 *
 * For a triangle (A, B, C) the cross product (B - A) x (C - A) is
 * perpendicular to the facet, and its length equals 2 * area of the facet.
 * Adding the unnormalized cross product to the three vertices equals adding
 * the unit facet normal multiplied by the facet area.
 *
 * The first and the last column of the grid are the same points on the
 * surface (phi = 0 and phi = 2*PI), so their sums are merged before
 * normalization.
 */
function CalcFacetAreaWeightedNormals(vertices, indices, uSegs, vSegs) {
    let normals = new Array(vertices.length).fill(0);

    for (let t = 0; t < indices.length; t += 3) {
        let ia = indices[t] * 3, ib = indices[t + 1] * 3, ic = indices[t + 2] * 3;

        let e1 = [vertices[ib]     - vertices[ia],
                  vertices[ib + 1] - vertices[ia + 1],
                  vertices[ib + 2] - vertices[ia + 2]];
        let e2 = [vertices[ic]     - vertices[ia],
                  vertices[ic + 1] - vertices[ia + 1],
                  vertices[ic + 2] - vertices[ia + 2]];

        let n = m4.cross(e1, e2);   // |n| = 2 * area

        for (let k of [ia, ib, ic]) {
            normals[k]     += n[0];
            normals[k + 1] += n[1];
            normals[k + 2] += n[2];
        }
    }

    // merge the seam
    for (let i = 0; i <= uSegs; i++) {
        let f = (i * (vSegs + 1)) * 3, l = (i * (vSegs + 1) + vSegs) * 3;
        for (let c = 0; c < 3; c++) {
            let sum = normals[f + c] + normals[l + c];
            normals[f + c] = normals[l + c] = sum;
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
    this.iVertexBuffer   = gl.createBuffer();
    this.iNormalBuffer   = gl.createBuffer();
    this.iTangentBuffer  = gl.createBuffer();
    this.iTexCoordBuffer = gl.createBuffer();
    this.iIndexBuffer    = gl.createBuffer();
    this.count = 0;

    function upload(buffer, array) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(array), gl.STATIC_DRAW);
    }

    this.BufferData = function(data) {
        if (data.vertices.length / 3 > 65536) {
            throw new Error("Too many vertices for 16-bit indices");
        }
        upload(this.iVertexBuffer,   data.vertices);
        upload(this.iNormalBuffer,   data.normals);
        upload(this.iTangentBuffer,  data.tangents);
        upload(this.iTexCoordBuffer, data.texCoords);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(data.indices), gl.STATIC_DRAW);

        this.count = data.indices.length;
    }

    function bind(buffer, location, size) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(location);
    }

    this.Draw = function() {
        bind(this.iVertexBuffer,   shProgram.iAttribVertex,   3);
        bind(this.iNormalBuffer,   shProgram.iAttribNormal,   3);
        bind(this.iTangentBuffer,  shProgram.iAttribTangent,  4);
        bind(this.iTexCoordBuffer, shProgram.iAttribTexCoord, 2);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    }
}
