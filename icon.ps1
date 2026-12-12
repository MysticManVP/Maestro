Add-Type -AssemblyName System.Drawing
$b=[Drawing.Bitmap]::new(256,256)
$g=[Drawing.Graphics]::FromImage($b)
$g.SmoothingMode='AntiAlias'
$r=[Drawing.Rectangle]::new(0,0,256,256)
$brush=[Drawing.Drawing2D.LinearGradientBrush]::new($r,[Drawing.Color]::FromArgb(141,118,255),[Drawing.Color]::FromArgb(53,51,192),55)
$shape=[Drawing.Drawing2D.GraphicsPath]::new()
$shape.AddArc(4,4,112,112,180,90)
$shape.AddArc(140,4,112,112,270,90)
$shape.AddArc(140,140,112,112,0,90)
$shape.AddArc(4,140,112,112,90,90)
$shape.CloseFigure()
$g.FillPath($brush,$shape)
$pen=[Drawing.Pen]::new([Drawing.Color]::White,21)
$pen.StartCap='Round'
$pen.EndCap='Round'
$pen.LineJoin='Round'
$g.DrawLines($pen,[Drawing.Point[]]@('53,170','79,78','127,170','177,78','202,170'))
$ms=[IO.MemoryStream]::new()
$b.Save($ms,[Drawing.Imaging.ImageFormat]::Png)
$writer=[IO.BinaryWriter]::new([IO.File]::Create((Join-Path $PWD 'maestro.ico')))
$writer.Write([byte[]](0,0,1,0,1,0,0,0,0,0,1,0,32,0))
$writer.Write([int]$ms.Length)
$writer.Write(22)
$writer.Write($ms.ToArray())
$writer.Dispose()
$g.Dispose()
$b.Dispose()
