package handler

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"

	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requestmodel"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
)

const svgVideoDirections = `Design a short animated vector illustration of the user's prompt, on a 960 by 540 canvas.
Return only JSON with this schema: {"background":"#rrggbb","layers":[{"path":"M ...","fill":"#rrggbb","frames":[[0,0,0,0,1,1],[1,100,0,0,1,1]]}]}.
Use up to 48 SVG layers in back-to-front order. Each layer is either an SVG path ("path") or plain centered text ("text", optional "fontSize" in px).
Colors are 6-digit hex. Layers may use fill "none" and optional hex "stroke" and positive "strokeWidth".
Each layer's frames are 1 to 16 tuples [normalizedTime, x, y, rotationDegrees, scale, opacity] in strictly increasing time order from 0 to 1.
For stationary layers use a single tuple. Motion is interpolated; use keyframes to animate the subject as requested.
Draw moving objects around their own local origin, then position them with x and y.
Use SVG path data only, without markup, scripts or URLs. Use text only if needed, in the user's language.`

type svgVideoReference struct {
	Use     string `json:"use"`
	DataURL string `json:"data_url"`
	Width   int    `json:"width"`
	Height  int    `json:"height"`
}

func svgVideoChatBody(body []byte) ([]byte, error) {
	var input struct {
		Model     string             `json:"model"`
		Prompt    string             `json:"prompt"`
		Seconds   int                `json:"seconds"`
		Reference *svgVideoReference `json:"reference"`
	}
	d := json.NewDecoder(bytes.NewReader(body))
	d.DisallowUnknownFields()
	if err := d.Decode(&input); err != nil || d.Decode(new(any)) != io.EOF {
		return nil, errors.New("invalid SVG video request")
	}
	if input.Seconds < 1 || input.Seconds > 60 {
		return nil, errors.New("video duration must be a whole number from 1 to 60 seconds")
	}
	if strings.TrimSpace(input.Model) == "" || strings.TrimSpace(input.Prompt) == "" || utf8.RuneCountInString(input.Prompt) > 4000 {
		return nil, errors.New("expected a model and a video description of up to 4000 characters")
	}
	instructions := fmt.Sprintf("%s\nTotal duration: %d seconds.", svgVideoDirections, input.Seconds)
	var content any = input.Prompt
	if ref := input.Reference; ref != nil {
		prefix, encoded, ok := strings.Cut(ref.DataURL, ",")
		if !ok || (prefix != "data:image/webp;base64" && prefix != "data:image/png;base64" && prefix != "data:image/jpeg;base64") ||
			len(encoded) == 0 || len(encoded) > 16<<20 || ref.Width < 1 || ref.Width > 1600 || ref.Height < 1 || ref.Height > 1600 {
			return nil, errors.New("invalid reference image")
		}
		if _, err := io.Copy(io.Discard, base64.NewDecoder(base64.StdEncoding, strings.NewReader(encoded))); err != nil {
			return nil, errors.New("invalid reference image encoding")
		}
		switch ref.Use {
		case "guide":
			instructions += "\nUse the supplied image as the visual reference. Recreate its subject and colors with animated vector layers."
		case "embed":
			instructions += fmt.Sprintf(`
The source photo is %d by %d. Include it visibly in the composition.
An additional layer type places the actual uploaded image: {"reference":true,"width":480,"frames":[[0,480,270,0,1,1]]}.
Include at least one such layer. Width is in canvas pixels, height follows the source aspect ratio, and x/y position its center.
Use layer order and keyframes to stage the photo with the other layers according to the request. Do not output image data or links.`, ref.Width, ref.Height)
		default:
			return nil, errors.New("unknown reference image use")
		}
		content = []gin.H{{"type": "text", "text": input.Prompt}, {"type": "image_url", "image_url": gin.H{"url": ref.DataURL}}}
	}
	return json.Marshal(gin.H{"model": input.Model, "stream": false, "messages": []gin.H{
		{"role": "system", "content": instructions}, {"role": "user", "content": content},
	}})
}

func PrepareSVGVideoGeneration(c *gin.Context) {
	body, err := pkghttputil.ReadRequestBodyWithPrealloc(c.Request)
	if err != nil {
		if !middleware.RejectRequestBodyReadError(c, "svg_video", err) {
			middleware.AbortWithRequestBodyReadFailure(c, "svg_video", err)
		}
		return
	}
	body, err = svgVideoChatBody(body)
	if err != nil {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": gin.H{"type": "invalid_request_error", "message": err.Error()}})
		return
	}
	c.Request.Header.Set("Content-Type", "application/json")
	requestmodel.ResetRequestBody(c.Request, body)
	c.Next()
}
