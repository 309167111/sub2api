package handler

import (
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestSVGVideoGeneration(t *testing.T) {
	payload := `{"model":"vision","seconds":6,"prompt":"Animate the sky","reference":{"use":"embed","data_url":"data:image/png;base64,YQ==","width":320,"height":200}}`
	body, err := svgVideoChatBody([]byte(payload))
	require.NoError(t, err)
	require.Equal(t, "vision", gjson.GetBytes(body, "model").String())
	require.Contains(t, gjson.GetBytes(body, "messages.0.content").String(), `"reference":true`)
	require.Equal(t, "Animate the sky", gjson.GetBytes(body, "messages.1.content.0.text").String())
	require.Equal(t, "data:image/png;base64,YQ==", gjson.GetBytes(body, "messages.1.content.1.image_url.url").String())
	for _, bad := range []string{
		strings.Replace(payload, `"model":`, `"rate_multiplier":0,"model":`, 1),
		strings.Replace(payload, "data:image/png;base64,YQ==", "https://example.test/image", 1),
		`{"model":"chat","messages":[]}`,
	} {
		_, err := svgVideoChatBody([]byte(bad))
		require.Error(t, err)
	}
}

func TestSVGVideoDuration(t *testing.T) {
	for _, seconds := range []string{"1", "4", "6", "10", "23", "60"} {
		body, err := svgVideoChatBody([]byte(fmt.Sprintf(`{"model":"chat","prompt":"Animate","seconds":%s}`, seconds)))
		require.NoError(t, err)
		require.Contains(t, gjson.GetBytes(body, "messages.0.content").String(), "Total duration: "+seconds+" seconds.")
	}
	for _, seconds := range []string{"0", "-1", "61", "3.5", "null"} {
		_, err := svgVideoChatBody([]byte(fmt.Sprintf(`{"model":"chat","prompt":"Animate","seconds":%s}`, seconds)))
		require.Error(t, err)
	}
}
