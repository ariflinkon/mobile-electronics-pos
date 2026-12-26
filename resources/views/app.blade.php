<!DOCTYPE html>
<html lang="bn">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <base href="{{ rtrim(url('/'), '/') }}/">
    <title>{{ $brand['title'] }}</title>
    <meta name="theme-color" content="#15171C">
    <meta name="robots" content="noindex">
    <link rel="icon" href="{{ $brand['pictures']['favicon'] ?? $brand['pictures']['icon'] ?? $brand['pictures']['mark'] }}">
    <link rel="apple-touch-icon" href="{{ $brand['pictures']['app'] ?? $brand['pictures']['mark'] }}">
    <link rel="manifest" href="manifest.webmanifest">
    @foreach ($files['css'] ?? [] as $css)
        <link rel="stylesheet" href="build/{{ $css }}">
    @endforeach
    <style>:root { --main: {{ $brand['colours']['main'] }}; }</style>
    <script type="module" src="build/{{ $files['file'] }}"></script>
</head>
<body>
    <div id="root"><p class="waking">{{ $brand['name'] }}</p></div>
    <noscript>এই সফটওয়্যার চালাতে ব্রাউজারে JavaScript চালু করুন।</noscript>
</body>
</html>
