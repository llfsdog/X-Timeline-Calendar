# 使用 .NET 绘制简单图标并保存为 PNG（X 风格蓝色 + 时间线折线）
Add-Type -AssemblyName System.Drawing
$sizes = @(16, 48, 128)
foreach ($size in $sizes) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::FromArgb(255, 29, 155, 240))
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, [math]::Max(1, $size/16))
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $m = $size / 48.0
  $pts = @(
    [System.Drawing.PointF]::new(14*$m, 32*$m),
    [System.Drawing.PointF]::new(20*$m, 25*$m),
    [System.Drawing.PointF]::new(28*$m, 13*$m),
    [System.Drawing.PointF]::new(34*$m, 21*$m),
    [System.Drawing.PointF]::new(34*$m, 37*$m)
  )
  $g.DrawLines($pen, $pts)
  $g.Dispose()
  $bmp.Save("$PSScriptRoot\icon$size.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
Write-Host "Generated icon16.png, icon48.png, icon128.png in icons folder."
