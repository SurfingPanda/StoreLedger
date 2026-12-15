@if($rows !== [])
    <table class="products {{ $variant ?? '' }}">
        <thead><tr>
            @foreach($rows[0] as $heading) <th scope="col">{{ $heading }}</th> @endforeach
        </tr></thead>
        <tbody>
            @foreach(array_slice($rows, 1) as $row)
                <tr>@foreach(array_pad($row, count($rows[0]), '') as $cell) <td>{{ $cell }}</td> @endforeach</tr>
            @endforeach
        </tbody>
    </table>
@endif
