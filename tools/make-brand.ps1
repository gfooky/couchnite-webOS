# Generates every CouchNite image from branding/couchnite-original.jpg (1024x1024: sofa + name):
#   tv/icon.png (80), tv/largeIcon.png (130)   app icons, sofa + name on the brand background
#   tv/splash.png (1920x1080)                   splash screen, full logo centered
#   tv/img/logo.png                             sofa with transparent background (in-app brand)
#   extension/icon.png (64)                     sofa with transparent background (Playnite)
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$source = [System.Drawing.Bitmap]::FromFile((Join-Path $root 'branding\couchnite-original.jpg'))

$background = [System.Drawing.Color]::FromArgb(15, 17, 30)          # the logo's own background
$sofa = New-Object System.Drawing.Rectangle 196, 306, 634, 394        # sofa area (measured), small margin
$full = New-Object System.Drawing.Rectangle 190, 300, 646, 572        # sofa + name

function New-Canvas([int]$w, [int]$h, [bool]$transparent) {
    $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    if ($transparent) { $g.Clear([System.Drawing.Color]::Transparent) } else { $g.Clear($background) }
    return @($bmp, $g)
}

# Fits $rect of the source into a $size square with $padding (fraction of the side).
function Save-Square([int]$size, [double]$padding, [string]$path, [bool]$transparent, [System.Drawing.Rectangle]$area = $sofa) {
    $canvas = New-Canvas $size $size $transparent
    $bmp = $canvas[0]; $g = $canvas[1]
    $inner = $size * (1 - 2 * $padding)
    $scale = [Math]::Min($inner / $area.Width, $inner / $area.Height)
    $w = $area.Width * $scale; $h = $area.Height * $scale
    $dest = New-Object System.Drawing.RectangleF (($size - $w) / 2), (($size - $h) / 2), $w, $h
    $g.DrawImage($script:art, $dest, (New-Object System.Drawing.RectangleF $area.X, $area.Y, $area.Width, $area.Height), [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose()
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Output "wrote $path"
}

# Copy of the source where the background becomes transparent (soft edge by colour distance).
function New-KeyedSource([System.Drawing.Rectangle]$area) {
    $keyed = New-Object System.Drawing.Bitmap $source.Width, $source.Height, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    for ($y = $area.Top; $y -lt $area.Bottom; $y++) {
        for ($x = $area.Left; $x -lt $area.Right; $x++) {
            $c = $source.GetPixel($x, $y)
            $d = [Math]::Sqrt([Math]::Pow($c.R - $background.R, 2) + [Math]::Pow($c.G - $background.G, 2) + [Math]::Pow($c.B - $background.B, 2))
            $a = [Math]::Max(0, [Math]::Min(255, ($d - 10) * 6))
            $keyed.SetPixel($x, $y, [System.Drawing.Color]::FromArgb([int]$a, $c.R, $c.G, $c.B))
        }
    }
    return $keyed
}

# sofa + name, without the (JPEG-noisy) background
$logoArea = New-Object System.Drawing.Rectangle 190, 300, 646, 572
$keyed = New-KeyedSource $logoArea

$script:art = $source
# the TV's app bar shows the icon without the name, so the icons carry it
Save-Square 80 0.04 (Join-Path $root 'tv\icon.png') $false $full
Save-Square 130 0.04 (Join-Path $root 'tv\largeIcon.png') $false $full

# splash: the whole logo (sofa + name) centered on the brand background
$canvas = New-Canvas 1920 1080 $false
$splash = $canvas[0]; $g = $canvas[1]
$g.DrawImage($keyed, (New-Object System.Drawing.Rectangle 600, 120, 720, 720))
$g.Dispose()
$splash.Save((Join-Path $root 'tv\splash.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$splash.Dispose()
Write-Output 'wrote tv\splash.png'

$script:art = $keyed
New-Item -ItemType Directory -Force (Join-Path $root 'tv\img') | Out-Null
Save-Square 256 0.02 (Join-Path $root 'tv\img\logo.png') $true
Save-Square 64 0.04 (Join-Path $root 'extension\icon.png') $true
$script:art.Dispose()
$source.Dispose()
