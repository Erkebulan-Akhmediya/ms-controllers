getpos p
atget id id
set recA 0
loop
receive m
rdata m rid type info info2
if((type=="A") && (recA==0))
	edge 1 rid
	set recA 1
	if(info==id)
		mark 1
		print p
		data d id "B" p
		send d rid
	else
		set prev rid
		data d id "A" info
		send d
	end
end
if(type=="B")
	mark 1
	data d id "B" info info2
	send d prev
end
