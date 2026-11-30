# Draws the app icons (rounded gradient square + play triangle) for the TV app and the extension.
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot

function New-Icon([int]$size, [string]$path, [bool]$withBackground) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)
    if ($withBackground) {
        $g.Clear([System.Drawing.Color]::FromArgb(20, 22, 28))
    }

    $pad = [int]($size * 0.12)
    $box = New-Object System.Drawing.Rectangle $pad, $pad, ($size - 2 * $pad), ($size - 2 * $pad)
    $r = [int]($box.Width * 0.28)
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $p.AddArc($box.X, $box.Y, $r, $r, 180, 90)
    $p.AddArc($box.Right - $r, $box.Y, $r, $r, 270, 90)
    $p.AddArc($box.Right - $r, $box.Bottom - $r, $r, $r, 0, 90)
    $p.AddArc($box.X, $box.Bottom - $r, $r, $r, 90, 90)
    $p.CloseFigure()
    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $box, ([System.Drawing.Color]::FromArgb(140, 123, 255)), ([System.Drawing.Color]::FromArgb(79, 209, 197)), 45
    $g.FillPath($brush, $p)

    $cx = $size / 2 + $size * 0.04
    $cy = $size / 2
    $t = $size * 0.2
    $tri = @(
        (New-Object System.Drawing.PointF ($cx - $t * 0.75), ($cy - $t)),
        (New-Object System.Drawing.PointF ($cx + $t), $cy),
        (New-Object System.Drawing.PointF ($cx - $t * 0.75), ($cy + $t))
    )
    $g.FillPolygon([System.Drawing.Brushes]::White, $tri)
    $g.Dispose()
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Output "wrote $path"
}

New-Icon 80 (Join-Path $root 'tv\icon.png') $false
New-Icon 130 (Join-Path $root 'tv\largeIcon.png') $false
New-Icon 64 (Join-Path $root 'extension\icon.png') $false
