package handler

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"image"
	"image/color"
	"image/png"
	"math"
	"math/big"
	mathrand "math/rand/v2"
	"sync"

	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
)

// Omit easily confused characters, especially 0/O, 1/I/L, 2/Z and 5/S.
func newLoginCode() (string, error) {
	const alphabet = "346789ABCDEFGHJKMNPQRTUVWXY"
	limit := big.NewInt(int64(len(alphabet)))
	var code [5]byte
	for i := range code {
		n, err := rand.Int(rand.Reader, limit)
		if err != nil {
			return "", err
		}
		code[i] = alphabet[n.Int64()]
	}
	return string(code[:]), nil
}

var loginFont = sync.OnceValues(func() (*opentype.Font, error) {
	return opentype.Parse(gobold.TTF)
})

func renderLoginCode(code string) (string, error) {
	const width, height = 152, 52
	ttf, err := loginFont()
	if err != nil {
		return "", err
	}
	face, err := opentype.NewFace(ttf, &opentype.FaceOptions{Size: 32, DPI: 72})
	if err != nil {
		return "", err
	}
	defer face.Close()

	// Only visual noise uses math/rand. Draw each glyph at a different baseline
	// and warp the raster so the response contains no text or font metadata.
	mask := image.NewAlpha(image.Rect(0, 0, width, height))
	d := font.Drawer{Dst: mask, Src: image.White, Face: face}
	for i, ch := range code {
		d.Dot = fixed.P(7+i*28+mathrand.IntN(4), 35+mathrand.IntN(7))
		d.DrawString(string(ch))
	}
	img := image.NewRGBA(mask.Bounds())
	phase := mathrand.Float64() * math.Pi * 2
	for x := range width {
		dy := int(3 * math.Sin(float64(x)/11+phase))
		for y := range height {
			dx := int(3 * math.Sin(float64(y)/7+phase+float64(x)/23))
			ink := uint16(mask.AlphaAt(x+dx, y+dy).A)
			img.SetRGBA(x, y, color.RGBA{239 - uint8(ink*210/255), 245 - uint8(ink*186/255), 255 - uint8(ink*144/255), 255})
		}
	}
	for range 3 {
		offset := mathrand.Float64() * math.Pi * 2
		for x := range width {
			y := 26 + int(17*math.Sin(float64(x)/27+offset))
			img.SetRGBA(x, y, color.RGBA{89, 135, 178, 255})
		}
	}
	for range 260 {
		img.SetRGBA(mathrand.IntN(width), mathrand.IntN(height), color.RGBA{125, 163, 195, 255})
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return "", err
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(buf.Bytes()), nil
}
