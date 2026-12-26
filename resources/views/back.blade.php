<!DOCTYPE html>
<html lang="bn">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $brand['title'] }}</title>
    <style>
        @foreach ($brand['letters']['faces'] as $face)
        @font-face { font-family: '{{ $face['family'] }}'; font-weight: {{ $face['weight'] }}; font-display: swap; src: url('{{ $face['url'] }}') format('woff2'); unicode-range: {{ $face['range'] }}; }
        @endforeach
        body { margin: 0; min-height: 100vh; display: grid; align-content: center; justify-items: start; gap: 20px; padding: 32px 24px; box-sizing: border-box; background: #F2F4F7; color: #15171C; font: 17px/1.6 {!! $brand['letters']['stack'] !!}; }
        img { height: 56px; }
        p { margin: 0; max-width: 32ch; }
        a { display: block; padding: 14px 28px; border-radius: 6px; background: {{ $brand['colours']['main'] }}; color: #fff; text-decoration: none; font-weight: 600; }
    </style>
</head>
<body>
    <img src="{{ $brand['pictures']['icon'] ?? $brand['pictures']['mark'] }}" alt="">
    <p>আপনার পরিচয় মিলেছে। অ্যাপ নিজে না খুললে নিচের বাটনে চাপুন।</p>
    <a id="go" href="{{ $to }}">অ্যাপে ফিরে যান</a>
    <script>location.href = document.getElementById('go').href</script>
</body>
</html>
