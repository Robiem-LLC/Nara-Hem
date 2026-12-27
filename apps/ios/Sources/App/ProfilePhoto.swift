import UIKit

/// Decodes profile photo data URIs into images and caches the results, and makes photos small
/// enough to share: a centred square JPEG of at most `maxBytes`, as the Android app does. A
/// detailed camera photo needs a smaller size or a lower quality than a simple one, so sizes and
/// qualities are tried in turn.
enum ProfilePhoto {
    private static let prefix = "data:image/jpeg;base64,"
    private static let cache = NSCache<NSString, UIImage>()

    /// The largest JPEG the household accepts as a profile photo, once encoded.
    static let maxBytes = 8_500

    /// Returns the decoded photo, or nil if the URI is missing or not a JPEG data URI.
    static func image(_ uri: String?) -> UIImage? {
        guard let uri, uri.hasPrefix(prefix) else { return nil }
        if let cached = cache.object(forKey: uri as NSString) { return cached }
        guard let raw = Data(base64Encoded: String(uri.dropFirst(prefix.count))),
            let image = UIImage(data: raw)
        else { return nil }
        cache.setObject(image, forKey: uri as NSString)
        return image
    }

    /// Returns the photo as a JPEG of at most `maxBytes`, or nil if it can't be made that small.
    static func jpeg(from image: UIImage) -> Data? {
        let size = image.size
        let square = min(size.width, size.height)
        guard square > 0 else { return nil }
        let format = UIGraphicsImageRendererFormat()
        // Real pixels, not screen points: at the phone's scale a 96-point photo is 288 pixels.
        format.scale = 1
        format.opaque = true
        for side in [128.0, 112.0, 96.0, 80.0] {
            let scale = side / square
            // Draws the whole photo scaled so its centre square fills the frame.
            let frame = CGRect(
                x: (side - size.width * scale) / 2, y: (side - size.height * scale) / 2,
                width: size.width * scale, height: size.height * scale)
            let cropped = UIGraphicsImageRenderer(
                size: CGSize(width: side, height: side), format: format
            ).image { _ in image.draw(in: frame) }
            for quality in [0.82, 0.70, 0.58, 0.45] {
                if let data = cropped.jpegData(compressionQuality: quality),
                    data.count <= maxBytes
                {
                    return data
                }
            }
        }
        return nil
    }
}
