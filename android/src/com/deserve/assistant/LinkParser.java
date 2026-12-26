package com.deserve.assistant;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 抖音 / B 站无水印直链解析，全部在本地完成，不依赖任何外部服务。
 * 返回 JSON：{ok:true, platform, id, title, video, images[], referer, ua} 或 {ok:false, msg}
 */
final class LinkParser {
    private static final String UA_MOBILE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
    private static final String UA_DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
    private static final String BILI_REF = "https://www.bilibili.com";

    private LinkParser() {}

    static String parse(String shareUrl) {
        try {
            if (shareUrl == null || shareUrl.trim().isEmpty()) return err("链接是空的");
            String u = shareUrl.trim();
            if (u.contains("douyin.com") || u.contains("iesdouyin.com")) return parseDouyin(u);
            if (u.contains("bilibili.com") || u.contains("b23.tv")) return parseBilibili(u);
            return err("只支持抖音和 B 站链接");
        } catch (SocketTimeoutException e) {
            return err("请求超时，请检查网络后重试");
        } catch (UnknownHostException | ConnectException e) {
            return err("网络连接失败，请检查网络");
        } catch (Exception e) {
            return err(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
        }
    }

    /* ---------------- 抖音 ---------------- */

    private static String parseDouyin(String shareUrl) throws Exception {
        String id = first(shareUrl, "/(?:video|note)/(\\d{15,})");
        if (id == null || id.isEmpty()) {
            Resp r = get(shareUrl, UA_MOBILE, null);
            id = first(r.url, "/(?:video|note)/(\\d{15,})");
            if (id == null) id = first(r.url, "modal_id=(\\d{15,})");
            if (id == null) id = first(r.body, "/(?:video|note)/(\\d{15,})");
            if (id == null) id = first(r.body, "modal_id=(\\d{15,})");
        }
        if (id == null || id.isEmpty()) return err("没能从抖音链接里识别出作品 id");

        Resp r = get("https://www.iesdouyin.com/share/video/" + id + "/", UA_MOBILE, null);
        if (r.code == 403 || r.code == 429) return err("抖音触发风控或限流（HTTP " + r.code + "），稍后再试");
        Matcher m = Pattern.compile("window\\._ROUTER_DATA\\s*=\\s*(\\{[\\s\\S]*?\\})\\s*;?\\s*</script>").matcher(r.body);
        if (!m.find()) {
            Resp r2 = get("https://www.iesdouyin.com/share/note/" + id + "/", UA_MOBILE, null);
            if (r2.code == 403 || r2.code == 429) return err("抖音触发风控或限流（HTTP " + r2.code + "），稍后再试");
            m = Pattern.compile("window\\._ROUTER_DATA\\s*=\\s*(\\{[\\s\\S]*?\\})\\s*;?\\s*</script>").matcher(r2.body);
            if (!m.find()) return err("抖音分享页结构变了或触发验证，暂时无法解析");
        }

        JSONObject ld = new JSONObject(m.group(1)).optJSONObject("loaderData");
        JSONObject item = null;
        if (ld != null) {
            Iterator<String> keys = ld.keys();
            while (keys.hasNext()) {
                JSONObject v = ld.optJSONObject(keys.next());
                if (v == null) continue;
                JSONObject res = v.optJSONObject("videoInfoRes");
                if (res == null) continue;
                JSONArray list = res.optJSONArray("item_list");
                if (list != null && list.length() > 0) { item = list.optJSONObject(0); break; }
            }
        }
        if (item == null) return err("分享页里没有作品数据（私密或已删除）");

        JSONObject video = item.optJSONObject("video");
        JSONObject playAddr = video == null ? null : video.optJSONObject("play_addr");
        JSONArray urls = playAddr == null ? null : playAddr.optJSONArray("url_list");
        String direct = "";
        if (urls != null) {
            for (int i = 0; i < urls.length(); i++) {
                String u = urls.optString(i, "");
                if (u.contains("playwm")) { direct = u.replace("playwm", "play"); break; }
            }
            if (direct.isEmpty()) {
                for (int i = 0; i < urls.length(); i++) {
                    String u = urls.optString(i, "");
                    if (u.contains("/play/")) { direct = u; break; }
                }
            }
        }
        if (direct.isEmpty() && playAddr != null) {
            String uri = playAddr.optString("uri", "");
            if (!uri.isEmpty()) direct = "https://aweme.snssdk.com/aweme/v1/play/?video_id=" + uri + "&ratio=1080p&line=0";
        }

        JSONArray images = new JSONArray();
        JSONArray imgs = item.optJSONArray("images");
        if (imgs != null) {
            for (int i = 0; i < imgs.length(); i++) {
                JSONObject im = imgs.optJSONObject(i);
                JSONArray ul = im == null ? null : im.optJSONArray("url_list");
                if (ul == null || ul.length() == 0) continue;
                // url_list 是无水印图，优先取 jpeg 版本（相册兼容性最好），没有就退回第一张
                String picked = "";
                for (int j = 0; j < ul.length(); j++) {
                    String u = ul.optString(j, "");
                    if (u.contains(".jpeg") || u.contains(".jpg")) { picked = u; break; }
                }
                if (picked.isEmpty()) picked = ul.optString(0, "");
                if (!picked.isEmpty()) images.put(picked);
            }
        }
        if (direct.isEmpty() && images.length() == 0) return err("没取到可用的直链");

        return new JSONObject()
                .put("ok", true)
                .put("platform", "douyin")
                .put("id", id)
                .put("title", item.optString("desc", "").trim())
                .put("video", direct)
                .put("images", images)
                .toString();
    }

    /* ---------------- B 站 ---------------- */

    private static String parseBilibili(String shareUrl) throws Exception {
        String bvid = first(shareUrl, "BV[0-9A-Za-z]{10}");
        if (bvid == null || bvid.isEmpty()) {
            Resp r = get(shareUrl, UA_MOBILE, null);
            bvid = first(r.url, "BV[0-9A-Za-z]{10}");
            if (bvid == null) bvid = first(r.body, "BV[0-9A-Za-z]{10}");
        }
        if (bvid == null || bvid.isEmpty()) return err("没能从 B 站链接里识别出 BV 号");

        Resp viewResp = get("https://api.bilibili.com/x/web-interface/view?bvid=" + bvid, UA_DESKTOP, BILI_REF);
        if (viewResp.code == 412 || viewResp.code == 429) return err("B 站触发风控限流（HTTP " + viewResp.code + "），稍后再试");
        if (viewResp.code >= 400) return err("B 站接口返回 HTTP " + viewResp.code);
        JSONObject view;
        try { view = new JSONObject(viewResp.body); }
        catch (Exception e) { return err("B 站返回数据异常，稍后再试"); }
        if (view.optInt("code", -1) != 0) {
            return err("取视频信息失败：" + view.optString("message", "code " + view.optInt("code")));
        }
        JSONObject d = view.optJSONObject("data");
        if (d == null) return err("视频信息为空");

        String wantP = first(shareUrl, "[?&]p=(\\d+)");
        JSONArray pages = d.optJSONArray("pages");
        JSONObject page = null;
        if (pages != null && pages.length() > 0) {
            page = pages.optJSONObject(0);
            if (wantP != null) {
                for (int i = 0; i < pages.length(); i++) {
                    JSONObject p = pages.optJSONObject(i);
                    if (p != null && String.valueOf(p.optInt("page", 0)).equals(wantP)) { page = p; break; }
                }
            }
        }
        String cid = page != null ? page.optString("cid", d.optString("cid")) : d.optString("cid");

        Resp playResp = get("https://api.bilibili.com/x/player/playurl?bvid=" + bvid
                + "&cid=" + cid + "&qn=64&fnval=0&fnver=0&fourk=1", UA_DESKTOP, BILI_REF);
        if (playResp.code == 412 || playResp.code == 429) return err("B 站触发风控限流（HTTP " + playResp.code + "），稍后再试");
        if (playResp.code >= 400) return err("B 站播放接口返回 HTTP " + playResp.code);
        JSONObject play;
        try { play = new JSONObject(playResp.body); }
        catch (Exception e) { return err("B 站播放数据异常，稍后再试"); }
        if (play.optInt("code", -1) != 0) {
            return err("取播放地址失败：" + play.optString("message", "code " + play.optInt("code")));
        }
        JSONObject pd = play.optJSONObject("data");
        JSONArray durl = pd == null ? null : pd.optJSONArray("durl");
        JSONObject seg = durl == null ? null : durl.optJSONObject(0);
        if (seg == null) return err("没有可下载的直链（可能是付费或需登录）");

        String title = d.optString("title", "");
        if (page != null && pages != null && pages.length() > 1) {
            title = title + " P" + page.optInt("page") + " " + page.optString("part", "");
        }

        return new JSONObject()
                .put("ok", true)
                .put("platform", "bilibili")
                .put("id", bvid)
                .put("title", title)
                .put("video", seg.optString("url", ""))
                .put("images", new JSONArray())
                .put("referer", BILI_REF)
                .put("ua", UA_DESKTOP)
                .toString();
    }

    /* ---------------- 工具 ---------------- */

    private static final class Resp {
        int code;
        String url;
        String body;
    }

    private static Resp get(String url, String ua, String referer) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(15000);
            c.setReadTimeout(25000);
            c.setRequestProperty("User-Agent", ua);
            if (referer != null) {
                c.setRequestProperty("Referer", referer);
                c.setRequestProperty("Origin", referer);
            }
            int code = c.getResponseCode();
            Resp r = new Resp();
            r.code = code;
            r.url = c.getURL().toString();
            r.body = readAll(code >= 400 ? c.getErrorStream() : c.getInputStream());
            return r;
        } finally {
            c.disconnect();
        }
    }

    private static String readAll(InputStream in) throws Exception {
        if (in == null) return "";
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
        in.close();
        return new String(bo.toByteArray(), StandardCharsets.UTF_8);
    }

    private static String first(String s, String re) {
        if (s == null) return null;
        Matcher m = Pattern.compile(re).matcher(s);
        if (!m.find()) return null;
        return m.groupCount() >= 1 ? m.group(1) : m.group(0);
    }

    private static String err(String msg) {
        try {
            return new JSONObject().put("ok", false).put("msg", msg).toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"msg\":\"解析失败\"}";
        }
    }
}
